//! `org.freedesktop.impl.portal.Print`: the shell's print dialog, and the job
//! sent to CUPS over IPP or saved as a PDF.
//!
//! `PreparePrint` asks and answers with GTK's `settings` and `page-setup` and
//! a token. `Print` sends the document with that token's choice, or asks
//! first without one. Save to PDF writes the application's own PDF to the
//! chosen file.
//!
//! An application's document arrives after `PreparePrint`'s dialog closes, so
//! that dialog only offers a preview: `Print` then shows the pages in a second
//! one before it sends them. A web page prints through [`engine`], and is
//! drawn beside the options as they change. [`preview`] keeps the pages.
//!
//! The printing beneath it has no bus: [`cups`] and [`ipp`] reach CUPS,
//! [`print_settings`] and [`print_media`] translate the dialog's options to
//! GTK's and IPP's names, and [`save_to_pdf`] is the printer that writes a
//! file.

pub mod cups;
pub mod engine;
pub mod ipp;
pub mod preview;
pub mod print_media;
pub mod print_settings;
mod raster;
pub mod save_to_pdf;

use std::collections::HashMap;
use std::io::Read;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::thread;

use crate::cups::{Cups, Offered};
use crate::preview::{is_pdf, Document, Previews, Source};
use crate::print_media::label;
use crate::print_settings::{page_setup, settings as gtk_settings, Preset};
use domicile_protocol::{
    Media, PortalAnswer, PortalKind, PrintDialog, PrintOptions, PrintPreview, Printer,
};
use tracing::debug;
use zbus::message::Header;
use zbus::object_server::ObjectServer;
use zbus::{OwnedFd, OwnedObjectPath, OwnedVariant, Variant};

use domicile_host::uri::file_uri;
use domicile_portal::queue::{Call, Queue};
use domicile_portal::reply::reply;

/// What printing needs, whoever prints.
#[derive(Clone)]
pub struct Desk {
    pub queue: Arc<Queue>,
    pub cups: Cups,
    /// The user's home directory, where Save to PDF's picker starts.
    pub home: String,
    pub previews: Arc<Previews>,
}

/// The `Print` backend object.
pub struct Print {
    pub desk: Desk,
    pub prepared: Mutex<Prepared>,
}

/// What each `PreparePrint` chose, by token, until `Print` takes it.
#[derive(Default)]
pub struct Prepared {
    last: u32,
    chosen: HashMap<u32, Chosen>,
}

/// Where the document goes, and its options.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Chosen {
    destination: Destination,
    options: PrintOptions,
}

/// Where a document goes.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Destination {
    /// A CUPS queue.
    Printer(String),
    /// A PDF file.
    File(PathBuf),
    /// Shown first, then to this CUPS queue, or a PDF file without one,
    /// unless the user picks another.
    Preview(Option<String>),
}

#[zbus::interface(name = "org.freedesktop.impl.portal.Print")]
impl Print {
    /// Ask, and answer with the choice as GTK settings and page setup, and a
    /// token for `Print`.
    #[allow(clippy::too_many_arguments)] // The spec's own signature.
    async fn prepare_print(
        &self,
        #[zbus(object_server)] server: &ObjectServer,
        #[zbus(header)] header: Header<'_>,
        handle: OwnedObjectPath,
        app_id: String,
        parent_window: String,
        title: String,
        settings: HashMap<String, OwnedVariant>,
        page_setup: HashMap<String, OwnedVariant>,
        options: HashMap<String, OwnedVariant>,
    ) -> (u32, HashMap<String, OwnedVariant>) {
        let call = Call::open(&self.desk.queue, server, &header, handle).await;
        let preset = Preset::read(&strings(&settings), &strings(&page_setup));
        let asked = Asked {
            app_id,
            parent_window,
            title,
            options,
        };
        let dialog = PrintDialog {
            preview: self
                .desk
                .previews
                .available()
                .then_some(PrintPreview::Offered),
            ..self
                .desk
                .dialog(asked.title.clone(), asked.accept_label(), &preset)
                .await
        };
        match self.choose(call, asked, dialog, None).await {
            Ok(chosen) => {
                let results = HashMap::from([
                    (
                        "settings",
                        dictionary(kept(settings, &chosen.destination), settings_of(&chosen)),
                    ),
                    (
                        "page-setup",
                        page_setup_answered(page_setup, &chosen.options),
                    ),
                ]);
                let token = self.prepared.lock().unwrap().keep(chosen);
                let results = results
                    .into_iter()
                    .map(|(key, value)| (key.to_string(), value))
                    .chain([("token".to_string(), OwnedVariant::from(token))])
                    .collect();
                (0, results)
            }
            Err(response) => (response, HashMap::new()),
        }
    }

    /// Print the PDF or PostScript document in `fd`, as the token's
    /// `PreparePrint` chose, or after asking.
    #[allow(clippy::too_many_arguments)] // The spec's own signature.
    async fn print(
        &self,
        #[zbus(object_server)] server: &ObjectServer,
        #[zbus(header)] header: Header<'_>,
        handle: OwnedObjectPath,
        app_id: String,
        parent_window: String,
        title: String,
        fd: OwnedFd,
        options: HashMap<String, OwnedVariant>,
    ) -> (u32, HashMap<String, OwnedVariant>) {
        let token = options
            .get("token")
            .and_then(|token| u32::try_from(token).ok());
        let prepared = token.and_then(|token| self.prepared.lock().unwrap().take(token));
        let document = match read(fd).await {
            Ok(document) => Arc::new(document),
            Err(why) => {
                tracing::error!(%why, "an application's document could not be read");
                return (2, HashMap::new());
            }
        };
        let asked = Asked {
            app_id,
            parent_window,
            title: title.clone(),
            options,
        };
        let chosen = match prepared {
            Some(Chosen {
                destination: Destination::Preview(printer),
                options: laid_out,
            }) => {
                let call = Call::open(&self.desk.queue, server, &header, handle).await;
                let dialog = self
                    .desk
                    .dialog(title.clone(), None, &Preset::default())
                    .await;
                let dialog = prepared_dialog(dialog, printer, &laid_out);
                self.choose(call, asked, dialog, Some(&document))
                    .await
                    .map(|chosen| Chosen {
                        options: as_laid_out(chosen.options, &laid_out),
                        ..chosen
                    })
            }
            // The application read the pages in `PreparePrint`'s settings and
            // put only those in the document.
            Some(chosen) => Ok(Chosen {
                options: PrintOptions {
                    pages: Vec::new(),
                    ..chosen.options
                },
                ..chosen
            }),
            None => {
                let call = Call::open(&self.desk.queue, server, &header, handle).await;
                let shown = self.desk.previews.available() && is_pdf(&document);
                let dialog = PrintDialog {
                    preview: shown.then_some(PrintPreview::Document),
                    ..self
                        .desk
                        .dialog(title.clone(), asked.accept_label(), &Preset::default())
                        .await
                };
                self.choose(call, asked, dialog, Some(&document)).await
            }
        };
        let printed = match chosen {
            Ok(chosen) => self.desk.send(chosen, title, document).await,
            Err(response) => return (response, HashMap::new()),
        };
        (if printed { 0 } else { 2 }, HashMap::new())
    }
}

/// What a call asks of the dialog.
struct Asked {
    app_id: String,
    parent_window: String,
    title: String,
    options: HashMap<String, OwnedVariant>,
}

impl Asked {
    /// The print button's label, if the application chose one.
    fn accept_label(&self) -> Option<String> {
        self.options
            .get("accept_label")
            .and_then(|label| <&str>::try_from(label).ok())
            .map(String::from)
    }
}

impl Print {
    /// Put `dialog` to the shell, showing the pages of `document` if it is
    /// there. `Err` is the portal's response: `1` when the user dismissed it.
    async fn choose(
        &self,
        call: Call<'_>,
        asked: Asked,
        dialog: PrintDialog,
        document: Option<&Document>,
    ) -> Result<Chosen, u32> {
        let previews = &self.desk.previews;
        let mut shown = None;
        let answer = call
            .ask_noting(
                asked.app_id,
                &asked.parent_window,
                PortalKind::Print(dialog),
                |id| {
                    if let Some(document) = document {
                        previews.show(id, Source::Document(Arc::clone(document)));
                        shown = Some(id);
                    }
                },
            )
            .await;
        if let Some(id) = shown {
            previews.hide(id);
        }
        chosen(answer)
    }
}

/// What the user chose in a print dialog. `Err` is the portal's response.
fn chosen(answer: PortalAnswer) -> Result<Chosen, u32> {
    match answer {
        PortalAnswer::Print { printer, options } => Ok(Chosen {
            destination: Destination::Printer(printer),
            options,
        }),
        PortalAnswer::SaveToPdf { path, options } => Ok(Chosen {
            destination: Destination::File(path.into()),
            options,
        }),
        PortalAnswer::PreviewPrint { printer, options } => Ok(Chosen {
            destination: Destination::Preview(printer),
            options,
        }),
        PortalAnswer::Canceled => Err(1),
        // The queue takes no other kind's answer; see `PortalKind::accepts`.
        PortalAnswer::Refused
        | PortalAnswer::Access
        | PortalAnswer::AppChooser { .. }
        | PortalAnswer::FileChooser(_)
        | PortalAnswer::RemoteDesktop { .. }
        | PortalAnswer::InputCapture
        | PortalAnswer::DynamicLauncher { .. }
        | PortalAnswer::ScreenCast { .. }
        | PortalAnswer::Screenshot { .. }
        | PortalAnswer::ScreenshotWindow { .. }
        | PortalAnswer::ScreenshotBrowserWindow { .. }
        | PortalAnswer::ScreenshotMarkedUp { .. }
        | PortalAnswer::PickColor { .. }
        | PortalAnswer::Agent { .. }
        | PortalAnswer::Change
        | PortalAnswer::GlobalShortcuts { .. }
        | PortalAnswer::Pressed
        | PortalAnswer::Released
        | PortalAnswer::Stop
        | PortalAnswer::Pause
        | PortalAnswer::Resume
        | PortalAnswer::Discard => Err(2),
    }
}

impl Desk {
    /// The dialog for the printers CUPS offers and Save to PDF, starting from
    /// `preset`, with no preview.
    async fn dialog(
        &self,
        title: String,
        accept_label: Option<String>,
        preset: &Preset,
    ) -> PrintDialog {
        let cups = self.cups.clone();
        // No CUPS is a dialog that says there are no printers.
        let offered = off_thread(move || cups.printers())
            .await
            .unwrap_or_else(|why| {
                debug!(%why, "CUPS offers no printers");
                Offered {
                    printers: Vec::new(),
                    default: None,
                }
            });
        dialog(title, accept_label, offered, preset, self.home.clone())
    }

    /// Send `document` where the user chose. Returns whether it got there.
    async fn send(&self, chosen: Chosen, title: String, document: Document) -> bool {
        let cups = self.cups.clone();
        let sent = off_thread(move || match &chosen.destination {
            Destination::Printer(printer) => cups
                .print(printer, &chosen.options, &title, &document)
                .map_err(|why| why.to_string()),
            Destination::File(path) => save_to_pdf::save(path, &document),
            Destination::Preview(_) => {
                unreachable!("a dialog that shows the pages does not offer to")
            }
        })
        .await;
        match sent {
            Ok(()) => true,
            Err(why) => {
                tracing::error!(%why, "a print job did not reach CUPS or its file");
                false
            }
        }
    }
}

/// `dialog`, for a document laid out as `laid_out`: it starts on `printer`,
/// or on saving to a PDF without one, and offers no other pages, paper or
/// orientation.
fn prepared_dialog(
    dialog: PrintDialog,
    printer: Option<String>,
    laid_out: &PrintOptions,
) -> PrintDialog {
    let fixed = |offered: Printer| Printer {
        media: laid_out
            .media
            .iter()
            .map(|name| Media {
                name: name.clone(),
                label: label(name),
            })
            .collect(),
        orientations: laid_out.orientation.into_iter().collect(),
        page_ranges: false,
        initial: as_laid_out(
            if printer.as_ref() == Some(&offered.name) {
                laid_out.clone()
            } else {
                PrintOptions {
                    copies: laid_out.copies.min(offered.copies_max),
                    ..offered.initial
                }
            },
            laid_out,
        ),
        ..offered
    };
    PrintDialog {
        printers: dialog.printers.into_iter().map(&fixed).collect(),
        pdf: fixed(dialog.pdf),
        preview: Some(PrintPreview::Prepared),
        printer: printer.clone(),
        ..dialog
    }
}

/// `options`, for a document the application laid out as `laid_out`, with
/// only the pages asked for.
fn as_laid_out(options: PrintOptions, laid_out: &PrintOptions) -> PrintOptions {
    PrintOptions {
        media: laid_out.media.clone(),
        orientation: laid_out.orientation,
        pages: Vec::new(),
        ..options
    }
}

/// Everything in `fd`. Its writer may take its time.
async fn read(fd: OwnedFd) -> std::io::Result<Vec<u8>> {
    off_thread(move || {
        let mut document = Vec::new();
        std::fs::File::from(std::os::fd::OwnedFd::from(fd)).read_to_end(&mut document)?;
        Ok(document)
    })
    .await
}

impl Prepared {
    /// Keep `chosen` for `Print`. Returns its token.
    fn keep(&mut self, chosen: Chosen) -> u32 {
        self.last += 1;
        self.chosen.insert(self.last, chosen);
        self.last
    }

    /// The choice for `token`, once.
    fn take(&mut self, token: u32) -> Option<Chosen> {
        self.chosen.remove(&token)
    }
}

/// The dialog for `offered` and Save to PDF, each starting from `preset`, and
/// from the application's printer, else CUPS's default.
fn dialog(
    title: String,
    accept_label: Option<String>,
    offered: Offered,
    preset: &Preset,
    home: String,
) -> PrintDialog {
    let printers: Vec<Printer> = offered
        .printers
        .into_iter()
        .map(|printer| Printer {
            initial: preset.applied(&printer),
            ..printer
        })
        .collect();
    let printer = preset
        .printer
        .clone()
        .filter(|wanted| printers.iter().any(|printer| &printer.name == wanted))
        .or(offered.default);
    let pdf = save_to_pdf::printer();
    PrintDialog {
        title,
        accept_label,
        printers,
        printer,
        home,
        pdf: Printer {
            initial: preset.applied(&pdf),
            ..pdf
        },
        preview: None,
    }
}

/// The string values of `map`. GTK writes every setting as one.
fn strings(map: &HashMap<String, OwnedVariant>) -> HashMap<String, String> {
    map.iter()
        .filter_map(|(key, value)| {
            <&str>::try_from(value)
                .ok()
                .map(|text| (key.clone(), text.to_string()))
        })
        .collect()
}

/// The settings of `given` that hold for a job to `destination`. GTK keeps
/// its last job's file in them, and reads one there as a printer that cannot
/// make copies, so it repeats the pages itself.
fn kept(
    mut given: HashMap<String, OwnedVariant>,
    destination: &Destination,
) -> HashMap<String, OwnedVariant> {
    if let Destination::Printer(_) | Destination::Preview(_) = destination {
        given.remove("output-uri");
        given.remove("output-file-format");
    }
    given
}

/// GTK's settings for `chosen`. A file is GTK's own "Print to File". One shown
/// first has no file yet.
fn settings_of(chosen: &Chosen) -> Vec<(&'static str, Variant<'static>)> {
    let settings = match &chosen.destination {
        Destination::Printer(printer) | Destination::Preview(Some(printer)) => {
            gtk_settings(printer, &chosen.options)
        }
        Destination::Preview(None) => gtk_settings("Print to File", &chosen.options),
        Destination::File(path) => gtk_settings("Print to File", &chosen.options)
            .into_iter()
            .chain([
                ("output-uri", file_uri(&path.display().to_string())),
                ("output-file-format", "pdf".to_string()),
            ])
            .collect(),
    };
    settings
        .into_iter()
        .map(|(key, value)| (key, Variant::from(value)))
        .collect()
}

/// GTK's page setup for `options`; none when its paper is unknown.
fn page_setup_of(options: &PrintOptions) -> Vec<(&'static str, Variant<'static>)> {
    page_setup(options)
        .map(|setup| {
            [
                Some(("Name", Variant::from(setup.name))),
                Some(("DisplayName", Variant::from(setup.display_name))),
                Some(("Width", Variant::from(setup.width_mm))),
                Some(("Height", Variant::from(setup.height_mm))),
                setup
                    .orientation
                    .map(|orientation| ("Orientation", Variant::from(orientation))),
            ]
            .into_iter()
            .flatten()
            .collect()
        })
        .unwrap_or_default()
}

/// The application's `given` page setup on the paper of `options`. GTK reads
/// `PPDName` before `Name`, so the paper it named goes with it.
fn page_setup_answered(
    mut given: HashMap<String, OwnedVariant>,
    options: &PrintOptions,
) -> OwnedVariant {
    let chosen = page_setup_of(options);
    if !chosen.is_empty() {
        given.remove("PPDName");
    }
    dictionary(given, chosen)
}

/// The application's `given` dictionary with `chosen` laid over it, so keys
/// this does not know go back as they came.
fn dictionary(
    mut given: HashMap<String, OwnedVariant>,
    chosen: Vec<(&'static str, Variant<'static>)>,
) -> OwnedVariant {
    for (key, value) in chosen {
        given.insert(
            key.to_string(),
            OwnedVariant::try_from(value).expect("a setting holds no file descriptor"),
        );
    }
    OwnedVariant::try_from(Variant::from(given)).expect("the application's own values are ownable")
}

/// Run `work` on its own thread, so a slow CUPS or document does not hold up
/// the bus.
async fn off_thread<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> T {
    let (replier, reply) = reply();
    thread::spawn(move || replier.send(work()));
    reply.await.expect("the work finished")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::os::unix::net::UnixListener;
    use std::sync::mpsc::{channel, Receiver};
    use std::thread;
    use std::time::Duration;

    use crate::cups::Endpoint;
    use crate::engine::EnginePrint;
    use crate::ipp::{self, Attribute, Group, Message, Value};
    use domicile_protocol::{PageRange, PortalAnswer, PortalKind, PortalRequest, PrintDialog};
    use zbus::{ObjectPath, Variant};

    use domicile_portal::testing as socket_pair;
    use domicile_portal::OBJECT_PATH;

    const PRINT: &str = "org.freedesktop.impl.portal.Print";

    type Results = HashMap<String, OwnedVariant>;

    /// A job CUPS took: its attributes and document.
    type Job = (Group, Vec<u8>);

    /// The backend on a socket pair, with CUPS at `endpoints`.
    struct Served {
        client: zbus::Connection,
        queue: Arc<Queue>,
        published: Receiver<Vec<PortalRequest>>,
        _server: zbus::Connection,
    }

    fn served(endpoints: Vec<Endpoint>) -> Served {
        served_showing(endpoints, Arc::default())
    }

    /// [`served`], with `showing` keeping the dialogs' pages.
    fn served_showing(endpoints: Vec<Endpoint>, showing: Arc<Previews>) -> Served {
        let queue = Arc::new(Queue::default());
        let (publish, published) = channel();
        queue.listen(
            move |items, _| {
                let _ = publish.send(items);
            },
            |_| true,
            |_| None,
        );
        let serving = Arc::clone(&queue);
        let desk = Desk {
            queue: serving,
            cups: Cups::new(endpoints, "me".into()),
            home: "/home/me".into(),
            previews: showing,
        };
        let (server, client) = socket_pair::connected(move |builder| {
            builder
                .serve_at(OBJECT_PATH, EnginePrint::new(desk.clone()))
                .serve_at(
                    OBJECT_PATH,
                    Print {
                        desk,
                        prepared: Mutex::default(),
                    },
                )
        });
        Served {
            client,
            queue,
            published,
            _server: server,
        }
    }

    /// CUPS with one printer, `office`, taking A4 or Letter, Letter by
    /// default. It answers `Print-Job` with `job_status`, and hands each job
    /// over.
    fn fake_cups(job_status: u16) -> (Endpoint, Receiver<Job>, tempfile::TempDir) {
        let dir = tempfile::tempdir().expect("a directory");
        let socket = dir.path().join("cups.sock");
        let listener = UnixListener::bind(&socket).expect("the socket bound");
        let (take, taken) = channel();
        thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.expect("a connection");
                let (request, data) = request(&mut stream);
                let (status, groups) = match request.code {
                    0x4001 | 0x4002 => (0, vec![office(Vec::new())]),
                    0x000b => (
                        0,
                        vec![office(vec![
                            Attribute::new(
                                "media-supported",
                                vec![
                                    Value::Keyword("iso_a4_210x297mm".into()),
                                    Value::Keyword("na_letter_8.5x11in".into()),
                                ],
                            ),
                            Attribute::new(
                                "media-default",
                                vec![Value::Keyword("na_letter_8.5x11in".into())],
                            ),
                            Attribute::new(
                                "copies-supported",
                                vec![Value::Range { lower: 1, upper: 9 }],
                            ),
                        ])],
                    ),
                    0x0002 => {
                        let job = request.groups(ipp::JOB).next().cloned();
                        let _ = take.send((job.expect("job attributes"), data));
                        (job_status, Vec::new())
                    }
                    other => panic!("an operation CUPS was not asked: {other:#x}"),
                };
                let body = Message {
                    code: status,
                    request_id: request.request_id,
                    groups: std::iter::once(Group {
                        tag: ipp::OPERATION,
                        attributes: Vec::new(),
                    })
                    .chain(groups)
                    .collect(),
                }
                .encoded(&[])
                .unwrap();
                write!(
                    stream,
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n",
                    body.len()
                )
                .unwrap();
                stream.write_all(&body).unwrap();
            }
        });
        (Endpoint::Socket(socket), taken, dir)
    }

    fn office(more: Vec<Attribute>) -> Group {
        let mut attributes = vec![Attribute::new(
            "printer-name",
            vec![Value::Name("office".into())],
        )];
        attributes.extend(more);
        Group {
            tag: ipp::PRINTER,
            attributes,
        }
    }

    /// The IPP request in one HTTP request, and the data after it.
    fn request(stream: &mut std::os::unix::net::UnixStream) -> (Message, Vec<u8>) {
        let mut reader = BufReader::new(stream);
        let mut length = 0;
        loop {
            let mut line = String::new();
            reader.read_line(&mut line).unwrap();
            if line == "\r\n" {
                break;
            }
            if let Some(value) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                length = value.trim().parse().unwrap();
            }
        }
        let mut body = vec![0; length];
        reader.read_exact(&mut body).unwrap();
        let (message, data) = Message::decoded(&body).expect("an IPP request");
        (message, data.to_vec())
    }

    fn strings(pairs: &[(&str, &str)]) -> Results {
        pairs
            .iter()
            .map(|(key, value)| {
                (
                    key.to_string(),
                    OwnedVariant::try_from(Variant::from(*value)).expect("ownable"),
                )
            })
            .collect()
    }

    /// Call `PreparePrint` from another thread.
    fn prepare(served: &Served, settings: Results) -> thread::JoinHandle<(u32, Results)> {
        let client = served.client.clone();
        thread::spawn(move || {
            zbus::block_on(client.call_method(
                None::<&str>,
                OBJECT_PATH,
                Some(PRINT),
                "PreparePrint",
                &(
                    ObjectPath::try_from("/r/1").expect("a path"),
                    "org.example.Editor",
                    "",
                    "Report",
                    settings,
                    strings(&[("PPDName", "Letter")]),
                    strings(&[("accept_label", "Print it")]),
                ),
            ))
            .expect("PreparePrint answered")
            .body()
            .deserialize()
            .expect("its reply")
        })
    }

    /// Call `Print` from another thread with `document` and `options`.
    fn print(
        served: &Served,
        document: &[u8],
        options: Results,
    ) -> thread::JoinHandle<(u32, Results)> {
        let client = served.client.clone();
        let (read, mut write) = std::io::pipe().expect("a pipe");
        write
            .write_all(document)
            .expect("the document fits the pipe");
        drop(write);
        thread::spawn(move || {
            zbus::block_on(client.call_method(
                None::<&str>,
                OBJECT_PATH,
                Some(PRINT),
                "Print",
                &(
                    ObjectPath::try_from("/r/2").expect("a path"),
                    "org.example.Editor",
                    "",
                    "Report",
                    zbus::Fd::from(&std::os::fd::OwnedFd::from(read)),
                    options,
                ),
            ))
            .expect("Print answered")
            .body()
            .deserialize()
            .expect("its reply")
        })
    }

    #[track_caller]
    fn asked(served: &Served) -> PrintDialog {
        let published = served
            .published
            .recv_timeout(Duration::from_secs(10))
            .expect("the queue published");
        match published.as_slice() {
            [PortalRequest {
                kind: PortalKind::Print(dialog),
                ..
            }] => dialog.clone(),
            other => panic!("not one print dialog: {other:?}"),
        }
    }

    fn two_copies(dialog: &PrintDialog) -> PortalAnswer {
        PortalAnswer::Print {
            printer: "office".into(),
            options: PrintOptions {
                copies: 2,
                ..dialog.printers[0].initial.clone()
            },
        }
    }

    fn dict(results: &Results, key: &str) -> HashMap<String, OwnedVariant> {
        results
            .get(key)
            .expect(key)
            .try_clone()
            .expect("cloned")
            .try_into()
            .expect("a dictionary")
    }

    fn text(dict: &HashMap<String, OwnedVariant>, key: &str) -> String {
        dict.get(key)
            .expect(key)
            .try_clone()
            .expect("cloned")
            .try_into()
            .expect("a string")
    }

    #[test]
    fn a_prepared_job_prints_with_its_token_and_no_second_dialog() {
        let (cups, jobs, _dir) = fake_cups(0);
        let served = served(vec![cups]);
        let preparing = prepare(
            &served,
            strings(&[("paper-format", "iso_a4"), ("app-own-key", "kept")]),
        );

        let dialog = asked(&served);
        assert_eq!(dialog.title, "Report");
        assert_eq!(dialog.accept_label.as_deref(), Some("Print it"));
        assert_eq!(dialog.printer.as_deref(), Some("office"));
        assert_eq!(
            dialog.printers[0].initial.media.as_deref(),
            Some("iso_a4_210x297mm"),
            "the application's paper"
        );
        served.queue.answer(1, two_copies(&dialog));

        let (response, results) = preparing.join().expect("the call returned");
        assert_eq!(response, 0);
        let settings = dict(&results, "settings");
        assert_eq!(text(&settings, "n-copies"), "1", "CUPS makes the copies");
        assert_eq!(text(&settings, "printer"), "office");
        assert_eq!(text(&settings, "app-own-key"), "kept");
        let page_setup = dict(&results, "page-setup");
        assert_eq!(text(&page_setup, "Name"), "iso_a4");
        assert!(
            !page_setup.contains_key("PPDName"),
            "the application's own paper, which GTK would read first"
        );
        let token = u32::try_from(results.get("token").expect("a token")).expect("a u32");
        assert_eq!(
            served.published.recv_timeout(Duration::from_secs(10)),
            Ok(Vec::new()),
            "the dialog went"
        );

        let printing = print(
            &served,
            b"%PDF-1.7",
            HashMap::from([("token".to_string(), OwnedVariant::from(token))]),
        );

        assert_eq!(
            printing.join().expect("the call returned"),
            (0, Results::new())
        );
        let (job, document) = jobs.recv().expect("CUPS took the job");
        assert_eq!(document, b"%PDF-1.7");
        assert_eq!(job.values("copies"), [Value::Integer(2)]);
        assert!(served.published.try_recv().is_err(), "no second dialog");
    }

    /// Prints a PDF by the token `prepared` answered with.
    fn print_prepared(served: &Served, prepared: &Results) -> thread::JoinHandle<(u32, Results)> {
        let token = u32::try_from(prepared.get("token").expect("a token")).expect("a u32");
        print(
            served,
            b"%PDF-1.7",
            HashMap::from([("token".to_string(), OwnedVariant::from(token))]),
        )
    }

    fn two_pages(dialog: &PrintDialog) -> PortalAnswer {
        PortalAnswer::Print {
            printer: "office".into(),
            options: PrintOptions {
                pages: vec![PageRange { first: 3, last: 4 }],
                ..dialog.printers[0].initial.clone()
            },
        }
    }

    #[test]
    fn a_prepared_job_leaves_its_pages_to_the_application() {
        let (cups, jobs, _dir) = fake_cups(0);
        let served = served(vec![cups]);
        let preparing = prepare(&served, Results::new());
        let dialog = asked(&served);
        served.queue.answer(1, two_pages(&dialog));
        let (_, results) = preparing.join().expect("the call returned");
        assert_eq!(text(&dict(&results, "settings"), "page-ranges"), "2-3");

        // The application's document holds only the pages it was told.
        let printing = print_prepared(&served, &results);

        assert_eq!(printing.join().expect("the call returned").0, 0);
        let (job, _) = jobs.recv().expect("CUPS took the job");
        assert_eq!(job.values("page-ranges"), []);
    }

    #[test]
    fn a_job_printed_without_a_token_has_its_pages_picked_by_cups() {
        let (cups, jobs, _dir) = fake_cups(0);
        let served = served(vec![cups]);
        let printing = print(&served, b"%PDF-1.7", Results::new());
        let dialog = asked(&served);
        served.queue.answer(1, two_pages(&dialog));

        assert_eq!(printing.join().expect("the call returned").0, 0);
        let (job, _) = jobs.recv().expect("CUPS took the job");
        assert_eq!(
            job.values("page-ranges"),
            [Value::Range { lower: 3, upper: 4 }]
        );
    }

    /// GTK repeats the pages itself when the settings name a file.
    #[test]
    fn a_printers_settings_name_no_file() {
        let (cups, _jobs, _dir) = fake_cups(0);
        let served = served(vec![cups]);
        let preparing = prepare(
            &served,
            strings(&[
                ("output-uri", "file:///tmp/gtkprintX"),
                ("output-file-format", "pdf"),
            ]),
        );
        let dialog = asked(&served);
        served.queue.answer(1, two_copies(&dialog));

        let (_, results) = preparing.join().expect("the call returned");

        let settings = dict(&results, "settings");
        assert!(!settings.contains_key("output-uri"));
        assert!(!settings.contains_key("output-file-format"));
    }

    #[test]
    fn a_print_without_a_token_asks_first() {
        let (cups, jobs, _dir) = fake_cups(0);
        let served = served(vec![cups]);
        let printing = print(&served, b"%!PS", Results::new());

        let dialog = asked(&served);
        assert_eq!(
            dialog.printers[0].initial.media.as_deref(),
            Some("na_letter_8.5x11in")
        );
        served.queue.answer(1, two_copies(&dialog));

        assert_eq!(printing.join().expect("the call returned").0, 0);
        assert_eq!(jobs.recv().expect("CUPS took the job").1, b"%!PS");
    }

    #[test]
    fn with_no_cups_the_dialog_offers_only_a_pdf() {
        let dir = tempfile::tempdir().expect("a directory");
        let served = served(vec![Endpoint::Socket(dir.path().join("cups.sock"))]);
        let printing = print(&served, b"%PDF", Results::new());

        let dialog = asked(&served);
        assert_eq!(dialog.printers, []);
        assert_eq!(dialog.pdf.description.as_deref(), Some("Save to PDF"));
        served.queue.answer(1, PortalAnswer::Canceled);

        assert_eq!(printing.join().expect("the call returned").0, 1);
    }

    #[test]
    fn a_prepared_pdf_is_written_to_its_file_and_not_to_cups() {
        let (cups, jobs, _cups_dir) = fake_cups(0);
        let served = served(vec![cups]);
        let dir = tempfile::tempdir().expect("a directory");
        let path = dir.path().join("My Report.pdf");
        let preparing = prepare(&served, strings(&[("paper-format", "iso_a4")]));

        let dialog = asked(&served);
        assert_eq!(dialog.home, "/home/me");
        assert_eq!(
            dialog.pdf.initial.media.as_deref(),
            Some("iso_a4_210x297mm"),
            "the application's paper"
        );
        served.queue.answer(
            1,
            PortalAnswer::SaveToPdf {
                path: path.display().to_string(),
                options: dialog.pdf.initial.clone(),
            },
        );

        let (response, results) = preparing.join().expect("the call returned");
        assert_eq!(response, 0);
        let settings = dict(&results, "settings");
        assert_eq!(text(&settings, "printer"), "Print to File");
        assert_eq!(text(&settings, "output-file-format"), "pdf");
        assert_eq!(
            text(&settings, "output-uri"),
            format!("file://{}/My%20Report.pdf", dir.path().display())
        );

        let printing = print_prepared(&served, &results);

        assert_eq!(
            printing.join().expect("the call returned"),
            (0, Results::new())
        );
        assert_eq!(std::fs::read(&path).expect("the file"), b"%PDF-1.7");
        assert!(jobs.try_recv().is_err(), "no print job");
    }

    #[test]
    fn a_document_that_is_not_a_pdf_is_not_saved_as_one() {
        let (cups, _jobs, _cups_dir) = fake_cups(0);
        let served = served(vec![cups]);
        let dir = tempfile::tempdir().expect("a directory");
        let path = dir.path().join("Report.pdf");
        let printing = print(&served, b"%!PS", Results::new());
        let dialog = asked(&served);
        served.queue.answer(
            1,
            PortalAnswer::SaveToPdf {
                path: path.display().to_string(),
                options: dialog.pdf.initial,
            },
        );

        assert_eq!(printing.join().expect("the call returned").0, 2);
        assert!(!path.exists());
    }

    #[test]
    fn a_job_cups_refuses_fails() {
        let (cups, _jobs, _dir) = fake_cups(0x0400);
        let served = served(vec![cups]);
        let printing = print(&served, b"%PDF", Results::new());
        let dialog = asked(&served);
        served.queue.answer(1, two_copies(&dialog));

        assert_eq!(printing.join().expect("the call returned").0, 2);
    }

    #[test]
    fn a_dismissed_dialog_is_canceled() {
        let (cups, _jobs, _dir) = fake_cups(0);
        let served = served(vec![cups]);
        let preparing = prepare(&served, Results::new());
        asked(&served);
        served.queue.answer(1, PortalAnswer::Canceled);

        assert_eq!(
            preparing.join().expect("the call returned"),
            (1, Results::new())
        );
    }

    #[test]
    fn a_print_closed_while_cups_is_slow_shows_no_dialog() {
        let dir = tempfile::tempdir().expect("a directory");
        let socket = dir.path().join("cups.sock");
        let cups = UnixListener::bind(&socket).expect("the socket bound");
        let served = served(vec![Endpoint::Socket(socket)]);
        let preparing = prepare(&served, strings(&[]));
        let (asked, _) = cups.accept().expect("the backend asks CUPS");

        zbus::block_on(served.client.call_method(
            None::<&str>,
            "/r/1",
            Some("org.freedesktop.impl.portal.Request"),
            "Close",
            &(),
        ))
        .expect("Close answered");
        drop(asked);

        assert_eq!(preparing.join().expect("answered").0, 2);
        assert!(served.published.try_iter().all(|items| items.is_empty()));
    }

    /// An engine that turns each PDF it is given into two pages, as
    /// Domicile's does over the bus.
    fn engine(served: &Served) {
        let client = served.client.clone();
        thread::spawn(move || {
            while let Ok(given) = call_engine(&client, "NextDocument", &()) {
                let (id, document, ..): (u32, OwnedFd, u32, u32, u32) =
                    given.body().deserialize().expect("a document");
                let mut pdf = Vec::new();
                std::fs::File::from(std::os::fd::OwnedFd::from(document))
                    .read_to_end(&mut pdf)
                    .expect("the document");
                assert!(is_pdf(&pdf));
                let pages = piped(&crate::raster::testing::blank(2, 5, 7));
                call_engine(&client, "Converted", &(id, pages)).expect("taken");
            }
        });
    }

    fn call_engine<B>(
        client: &zbus::Connection,
        method: &str,
        body: &B,
    ) -> zbus::Result<zbus::message::Message>
    where
        B: zbus::export::serde::Serialize + zbus::DynamicType,
    {
        socket_pair::call(client, "com.domicile_desktop.Print", method, body)
    }

    /// A pipe holding `document`.
    fn piped(document: &[u8]) -> OwnedFd {
        let (read, mut write) = std::io::pipe().expect("a pipe");
        write
            .write_all(document)
            .expect("the document fits the pipe");
        std::os::fd::OwnedFd::from(read).into()
    }

    /// [`served`] with an [`engine`] to draw pages.
    fn served_with_an_engine(endpoints: Vec<Endpoint>) -> (Served, Arc<Previews>) {
        let previews = Arc::new(Previews::default());
        let served = served_showing(endpoints, Arc::clone(&previews));
        engine(&served);
        while !previews.available() {
            thread::yield_now();
        }
        (served, previews)
    }

    /// The dialog's id, from [`asked`]'s list.
    #[track_caller]
    fn next_dialog(served: &Served) -> (u32, PrintDialog) {
        loop {
            let published = served
                .published
                .recv_timeout(Duration::from_secs(10))
                .expect("the queue published");
            if let [PortalRequest {
                id,
                kind: PortalKind::Print(dialog),
                ..
            }] = published.as_slice()
            {
                return (*id, dialog.clone());
            }
        }
    }

    fn pages(previews: &Previews, id: u32, options: &PrintOptions) -> usize {
        use domicile_host::system::PrintPages;
        previews.draw(id, options).expect("drawn").1.len()
    }

    #[test]
    fn an_application_with_no_engine_to_draw_it_is_offered_no_preview() {
        let served = served(Vec::new());
        let preparing = prepare(&served, Results::new());

        assert_eq!(asked(&served).preview, None);
        served.queue.answer(1, PortalAnswer::Canceled);

        assert_eq!(preparing.join().expect("the call returned").0, 1);
    }

    #[test]
    fn a_previewed_job_shows_its_pages_before_it_prints() {
        let (cups, jobs, _dir) = fake_cups(0);
        let (served, previews) = served_with_an_engine(vec![cups]);
        let preparing = prepare(&served, strings(&[("paper-format", "iso_a4")]));
        let (first, dialog) = next_dialog(&served);
        assert_eq!(dialog.preview, Some(PrintPreview::Offered));
        served.queue.answer(
            first,
            PortalAnswer::PreviewPrint {
                printer: Some("office".into()),
                options: PrintOptions {
                    pages: vec![PageRange { first: 3, last: 4 }],
                    copies: 2,
                    ..dialog.printers[0].initial.clone()
                },
            },
        );
        let (response, results) = preparing.join().expect("the call returned");
        assert_eq!(response, 0);
        assert_eq!(text(&dict(&results, "settings"), "printer"), "office");

        let printing = print_prepared(&served, &results);

        let (second, dialog) = next_dialog(&served);
        assert_eq!(dialog.preview, Some(PrintPreview::Prepared));
        assert_eq!(dialog.printer.as_deref(), Some("office"));
        let office = &dialog.printers[0];
        assert_eq!(office.initial.copies, 2, "as chosen the first time");
        assert_eq!(office.initial.pages, [], "the document holds only those");
        assert_eq!(
            office.media,
            [Media {
                name: "iso_a4_210x297mm".into(),
                label: "A4 (210 × 297 mm)".into(),
            }],
            "the paper it was laid out for, and no other"
        );
        assert!(!office.page_ranges);
        assert_eq!(pages(&previews, second, &office.initial), 2);
        assert!(jobs.try_recv().is_err(), "nothing printed yet");
        served.queue.answer(
            second,
            PortalAnswer::Print {
                printer: "office".into(),
                options: PrintOptions {
                    media: Some("na_letter_8.5x11in".into()),
                    copies: 3,
                    ..office.initial.clone()
                },
            },
        );

        assert_eq!(printing.join().expect("the call returned").0, 0);
        let (job, document) = jobs.recv().expect("CUPS took the job");
        assert_eq!(document, b"%PDF-1.7");
        assert_eq!(job.values("copies"), [Value::Integer(3)]);
        assert_eq!(
            job.values("media"),
            [Value::Keyword("iso_a4_210x297mm".into())],
            "the paper it was laid out for"
        );
    }

    #[test]
    fn a_previewed_job_can_still_be_canceled() {
        let (cups, jobs, _dir) = fake_cups(0);
        let (served, previews) = served_with_an_engine(vec![cups]);
        let preparing = prepare(&served, Results::new());
        let (first, dialog) = next_dialog(&served);
        served.queue.answer(
            first,
            PortalAnswer::PreviewPrint {
                printer: None,
                options: dialog.pdf.initial,
            },
        );
        let (_, results) = preparing.join().expect("the call returned");
        let settings = dict(&results, "settings");
        assert_eq!(text(&settings, "printer"), "Print to File");
        assert!(!settings.contains_key("output-uri"), "no file was picked");
        let printing = print_prepared(&served, &results);
        let (second, dialog) = next_dialog(&served);
        assert_eq!(dialog.printer, None, "it starts on saving to a PDF");

        served.queue.answer(second, PortalAnswer::Canceled);

        assert_eq!(printing.join().expect("the call returned").0, 1);
        assert!(jobs.try_recv().is_err());
        use domicile_host::system::PrintPages;
        assert!(
            previews.draw(second, &dialog.pdf.initial).is_err(),
            "its pages went with it"
        );
    }

    #[test]
    fn a_finished_document_shows_its_pages_beside_the_options() {
        let (cups, jobs, _dir) = fake_cups(0);
        let (served, previews) = served_with_an_engine(vec![cups]);
        let printing = print(&served, b"%PDF-1.7", Results::new());

        let (id, dialog) = next_dialog(&served);
        assert_eq!(dialog.preview, Some(PrintPreview::Document));
        assert_eq!(pages(&previews, id, &dialog.printers[0].initial), 2);
        served.queue.answer(id, two_copies(&dialog));

        assert_eq!(printing.join().expect("the call returned").0, 0);
        assert_eq!(jobs.recv().expect("CUPS took the job").1, b"%PDF-1.7");
    }

    /// What the engine is told is next for a page.
    type Next = (u32, u32, u32, bool, Vec<(u32, u32)>);

    /// Prints a web page from another thread, as the engine does: it draws
    /// each layout as a PDF that names it, and hands over the layouts and how
    /// it ended.
    fn print_page(served: &Served) -> thread::JoinHandle<(Vec<Next>, u32)> {
        let client = served.client.clone();
        thread::spawn(move || {
            let page = call_engine(&client, "PrintPage", &("News",)).expect("a page");
            let id: u32 = page.body().deserialize().expect("its number");
            let first = call_engine(&client, "Next", &(id,)).expect("asked");
            let mut next: Next = first.body().deserialize().expect("what is first");
            let mut layouts = Vec::new();
            while next.0 == 0 {
                let pdf = piped(format!("%PDF-{next:?}").as_bytes());
                layouts.push(next);
                let reply = call_engine(&client, "Drawn", &(id, pdf)).expect("taken");
                next = reply.body().deserialize().expect("what is next");
            }
            (layouts, next.0)
        })
    }

    const LETTER: (u32, u32, u32, bool) = (0, 215_900, 279_400, false);

    fn layout(pages: Vec<(u32, u32)>) -> Next {
        let (what, width, height, landscape) = LETTER;
        (what, width, height, landscape, pages)
    }

    #[test]
    fn a_web_page_is_drawn_beside_its_options_and_printed_as_drawn() {
        let (cups, jobs, _dir) = fake_cups(0);
        let (served, previews) = served_with_an_engine(vec![cups]);
        let printing = print_page(&served);

        let (id, dialog) = next_dialog(&served);
        assert_eq!(dialog.title, "News");
        assert_eq!(dialog.preview, Some(PrintPreview::Live));
        assert_eq!(pages(&previews, id, &dialog.printers[0].initial), 2);
        served.queue.answer(id, two_pages(&dialog));

        let (layouts, ended) = printing.join().expect("the page ended");
        assert_eq!(layouts, [layout(Vec::new())], "drawn once");
        assert_eq!(ended, 1, "printed");
        let (job, document) = jobs.recv().expect("CUPS took the job");
        assert_eq!(document, format!("%PDF-{:?}", layouts[0]).as_bytes());
        assert_eq!(
            job.values("page-ranges"),
            [Value::Range { lower: 3, upper: 4 }]
        );
    }

    #[test]
    fn a_web_page_saved_as_a_pdf_holds_only_the_pages_picked() {
        let (served, previews) = served_with_an_engine(Vec::new());
        let dir = tempfile::tempdir().expect("a directory");
        let path = dir.path().join("News.pdf");
        let printing = print_page(&served);
        let (id, dialog) = next_dialog(&served);
        pages(&previews, id, &dialog.pdf.initial);

        served.queue.answer(
            id,
            PortalAnswer::SaveToPdf {
                path: path.display().to_string(),
                options: PrintOptions {
                    pages: vec![PageRange { first: 2, last: 2 }],
                    ..dialog.pdf.initial
                },
            },
        );

        let (layouts, ended) = printing.join().expect("the page ended");
        assert_eq!(layouts, [layout(Vec::new()), layout(vec![(2, 2)])]);
        assert_eq!(ended, 1);
        assert_eq!(
            std::fs::read_to_string(path).expect("the file"),
            format!("%PDF-{:?}", layouts[1])
        );
    }

    #[test]
    fn the_next_web_page_starts_with_the_last_ones_paper_and_printer() {
        let (cups, _jobs, _dir) = fake_cups(0);
        let (served, _previews) = served_with_an_engine(vec![cups]);
        let printing = print_page(&served);
        let (id, dialog) = next_dialog(&served);
        served.queue.answer(
            id,
            PortalAnswer::Print {
                printer: "office".into(),
                options: PrintOptions {
                    media: Some("iso_a4_210x297mm".into()),
                    copies: 5,
                    ..dialog.printers[0].initial.clone()
                },
            },
        );
        assert_eq!(printing.join().expect("the page ended").1, 1);

        let printing = print_page(&served);

        let (id, dialog) = next_dialog(&served);
        let initial = &dialog.printers[0].initial;
        assert_eq!(initial.media.as_deref(), Some("iso_a4_210x297mm"));
        assert_eq!(initial.copies, 1, "the copies were that page's");
        served.queue.answer(id, PortalAnswer::Canceled);
        assert_eq!(printing.join().expect("the page ended").1, 2, "canceled");
    }

    #[test]
    fn a_web_page_that_cups_refuses_is_said_to_have_failed() {
        let (cups, _jobs, _dir) = fake_cups(0x0504);
        let (served, _previews) = served_with_an_engine(vec![cups]);
        let printing = print_page(&served);
        let (id, dialog) = next_dialog(&served);

        served.queue.answer(id, two_copies(&dialog));

        assert_eq!(printing.join().expect("the page ended").1, 3);
    }

    #[test]
    fn an_engine_that_asks_again_is_told_what_is_next() {
        let (served, previews) = served_with_an_engine(Vec::new());
        let printing = print_page(&served);
        let (id, dialog) = next_dialog(&served);
        let client = served.client.clone();
        let again = thread::spawn(move || {
            let next = call_engine(&client, "Next", &(1_u32,)).expect("asked");
            let next: Next = next.body().deserialize().expect("what is next");
            let pdf = piped(b"%PDF-");
            call_engine(&client, "Drawn", &(1_u32, pdf)).expect("taken");
            next
        });
        assert!(printing.join().is_err(), "the first call was given up on");

        assert_eq!(pages(&previews, id, &dialog.pdf.initial), 2);

        served.queue.answer(id, PortalAnswer::Canceled);
        assert_eq!(again.join().expect("the page ended"), layout(Vec::new()));
    }

    /// The user cancels as the engine draws, so it waits for nothing next.
    #[test]
    fn a_web_page_canceled_as_it_is_drawn_ends_at_once() {
        use domicile_host::system::PrintPages;
        let (served, previews) = served_with_an_engine(Vec::new());
        let client = served.client.clone();
        let page = call_engine(&client, "PrintPage", &("News",)).expect("a page");
        let page: u32 = page.body().deserialize().expect("its number");
        let (id, dialog) = next_dialog(&served);
        let over = {
            let client = client.clone();
            thread::spawn(move || call_engine(&client, "Ended", &(page,)))
        };
        let drawing = thread::spawn(move || previews.draw(id, &dialog.pdf.initial));
        call_engine(&client, "Next", &(page,)).expect("a layout to draw");

        served.queue.answer(id, PortalAnswer::Canceled);

        let ended = over.join().expect("asked").expect("the page ended");
        assert_eq!(ended.body().deserialize::<u32>().expect("how"), 2);
        assert!(drawing.join().expect("answered").is_err());
        assert!(call_engine(&client, "Next", &(page,)).is_err(), "let go");
    }

    #[test]
    fn a_web_page_that_closes_takes_its_dialog_with_it() {
        let (served, _previews) = served_with_an_engine(Vec::new());
        let client = &served.client;
        let page = call_engine(client, "PrintPage", &("News",)).expect("a page");
        let id: u32 = page.body().deserialize().expect("its number");
        next_dialog(&served);

        call_engine(client, "Stop", &(id,)).expect("stopped");

        assert_eq!(
            served.published.recv_timeout(Duration::from_secs(10)),
            Ok(Vec::new()),
            "the dialog went"
        );
        assert!(call_engine(client, "Next", &(id,)).is_err(), "let go");
    }
}
