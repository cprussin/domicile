//! `com.domicile_desktop.Print`: how the engine prints a web page, and draws
//! the pages every print dialog shows.
//!
//! The engine calls and nothing calls it, so each method that gives it work
//! returns once there is some:
//!
//! - `PrintPage` puts the dialog up. `Next` returns the first layout to draw,
//!   and `Drawn` hands in its PDF and returns the next one, until the page is
//!   printed or canceled. `Ended` returns then too, as the engine may be
//!   drawing, and so waiting for nothing else.
//! - `NextDocument` returns a PDF to turn into pictures, which `Converted`
//!   brings back.
//!
//! The engine gives up on a call after an hour. It then asks for what is next
//! again, which replaces the one waiting.
//!
//! It is no portal: a web page's own `window.print()` is the engine's to
//! carry out, and the portal's `Print` cannot draw a document again.

use std::collections::HashMap;
use std::io::Write;
use std::os::fd::OwnedFd as StdFd;
use std::sync::{Arc, Mutex};
use std::thread;

use domicile_portal::queue::ask_noting;
use domicile_protocol::{PortalKind, PrintDialog, PrintOptions, PrintPreview};
use zbus::message::Header;
use zbus::{fdo, OwnedFd};

use crate::preview::{Conversion, Document, Ended, Layout, Next, Source, Undrawn, WebPage};
use crate::print_settings::Preset;
use crate::{chosen, read, Chosen, Desk, Destination};

/// The engine's interface.
pub struct EnginePrint {
    desk: Desk,
    pages: Mutex<Pages>,
    /// What the last page printed with, where the next one starts.
    last: Arc<Mutex<Preset>>,
}

/// The web pages being printed.
#[derive(Default)]
struct Pages {
    last: u32,
    printing: HashMap<u32, Printing>,
}

struct Printing {
    page: Arc<WebPage>,
    /// Its dialog, once it is up.
    dialog: Arc<Mutex<Option<u32>>>,
    /// The engine's bus name. `None` on a connection with no bus, as in
    /// tests.
    engine: Option<String>,
}

/// What the engine does next: `0` draws the page, and the rest end it, as
/// [`number`] has them. Then the paper upright in micrometers,
/// whether the page runs along its long side, and the only pages wanted,
/// counted from 1, or none for all of them.
type NextReply = (u32, u32, u32, bool, Vec<(u32, u32)>);

#[zbus::interface(name = "com.domicile_desktop.Print")]
impl EnginePrint {
    /// Print a web page named `title`. Returns a number for it.
    async fn print_page(&self, #[zbus(header)] header: Header<'_>, title: String) -> u32 {
        let page = Arc::new(WebPage::default());
        let dialog = Arc::default();
        let id = {
            let mut pages = self.pages.lock().unwrap();
            pages.last += 1;
            let id = pages.last;
            pages.printing.insert(
                id,
                Printing {
                    page: Arc::clone(&page),
                    dialog: Arc::clone(&dialog),
                    engine: header.sender().map(|sender| sender.to_string()),
                },
            );
            id
        };
        let (desk, last) = (self.desk.clone(), Arc::clone(&self.last));
        thread::spawn(move || {
            zbus::block_on(print(&desk, &last, &page, &dialog, title));
        });
        id
    }

    /// What is next for page `id`.
    async fn next(&self, id: u32) -> fdo::Result<NextReply> {
        self.answer(id, None).await
    }

    /// Page `id` was drawn as the PDF in `document`. Returns what is next.
    async fn drawn(&self, id: u32, document: OwnedFd) -> fdo::Result<NextReply> {
        let document = read(document)
            .await
            .map(Document::new)
            .map_err(|why| Undrawn::Engine(why.to_string()));
        self.answer(id, Some(document)).await
    }

    /// Page `id` could not be drawn. Returns what is next.
    async fn not_drawn(&self, id: u32, why: String) -> fdo::Result<NextReply> {
        self.answer(id, Some(Err(Undrawn::Engine(why)))).await
    }

    /// Wait for page `id` to end. Returns how, as [`number`] has it.
    async fn ended(&self, id: u32) -> fdo::Result<u32> {
        let ended = self.page(id)?.over().await.ok_or_else(|| asked_again(id))?;
        self.let_go(id);
        Ok(number(ended))
    }

    /// Page `id` is gone, so its dialog goes too. One already printed is let
    /// go.
    async fn stop(&self, id: u32) {
        let printing = self.pages.lock().unwrap().printing.remove(&id);
        if let Some(printing) = printing {
            printing.stop(&self.desk);
        }
    }

    /// Wait for a PDF to turn into PWG Raster. Returns a number for it, the
    /// PDF, a page's width and height in pixels, and its dots an inch.
    ///
    /// An engine asks as it starts, so what another left is given up on.
    async fn next_document(
        &self,
        #[zbus(header)] header: Header<'_>,
    ) -> fdo::Result<(u32, OwnedFd, u32, u32, u32)> {
        let engine = header.sender().map(|sender| sender.to_string());
        let left: Vec<Printing> = self
            .pages
            .lock()
            .unwrap()
            .printing
            .extract_if(|_, printing| printing.engine != engine)
            .map(|(_, printing)| printing)
            .collect();
        for printing in left {
            printing.stop(&self.desk);
        }
        let Conversion {
            id,
            document,
            size: (width, height),
            dpi,
        } = self
            .desk
            .previews
            .next_conversion()
            .await
            .ok_or_else(|| fdo::Error::Failed("another engine asked for documents".into()))?;
        let document = piped(document).map_err(|why| fdo::Error::Failed(why.to_string()))?;
        Ok((id, document.into(), width, height, dpi))
    }

    /// Document `id` is the PWG Raster in `raster`.
    async fn converted(&self, id: u32, raster: OwnedFd) {
        let raster = read(raster).await.map_err(|why| why.to_string());
        self.desk.previews.converted(id, raster);
    }

    /// Document `id` could not be converted.
    async fn not_converted(&self, id: u32, why: String) {
        self.desk.previews.converted(id, Err(why));
    }
}

impl EnginePrint {
    pub fn new(desk: Desk) -> EnginePrint {
        EnginePrint {
            desk,
            pages: Mutex::default(),
            last: Arc::default(),
        }
    }

    /// The engine brought `drawn` back for page `id`, if it drew it: what is
    /// next.
    async fn answer(
        &self,
        id: u32,
        drawn: Option<Result<Document, Undrawn>>,
    ) -> fdo::Result<NextReply> {
        let next = self.page(id)?.next(drawn).await;
        self.told(id, next)
    }

    fn page(&self, id: u32) -> fdo::Result<Arc<WebPage>> {
        self.pages
            .lock()
            .unwrap()
            .printing
            .get(&id)
            .map(|printing| Arc::clone(&printing.page))
            .ok_or_else(|| fdo::Error::InvalidArgs(format!("no page {id} is printing")))
    }

    /// Page `id` ended, and the engine knows.
    fn let_go(&self, id: u32) {
        self.pages.lock().unwrap().printing.remove(&id);
    }

    /// What the engine is told is next for page `id`, which is let go of once
    /// it ended.
    fn told(&self, id: u32, next: Option<Next>) -> fdo::Result<NextReply> {
        Ok(match next.ok_or_else(|| asked_again(id))? {
            Next::Draw(Layout {
                width_um,
                height_um,
                landscape,
                pages,
            }) => {
                let pages = pages
                    .into_iter()
                    .map(|range| (range.first, range.last))
                    .collect();
                (0, width_um, height_um, landscape, pages)
            }
            Next::End(ended) => {
                self.let_go(id);
                (number(ended), 0, 0, false, Vec::new())
            }
        })
    }
}

/// How a page ended, as the engine reads it.
fn number(ended: Ended) -> u32 {
    match ended {
        Ended::Printed => 1,
        Ended::Canceled => 2,
        Ended::Failed => 3,
    }
}

fn asked_again(id: u32) -> fdo::Error {
    fdo::Error::Failed(format!("page {id} was asked about again"))
}

impl Printing {
    /// Take its dialog down.
    fn stop(self, desk: &Desk) {
        self.page.end(Ended::Canceled);
        if let Some(dialog) = *self.dialog.lock().unwrap() {
            desk.queue.withdraw(dialog);
        }
    }
}

/// Ask where `page` goes, and send it there.
async fn print(
    desk: &Desk,
    last: &Mutex<Preset>,
    page: &Arc<WebPage>,
    dialog: &Mutex<Option<u32>>,
    title: String,
) {
    let preset = last.lock().unwrap().clone();
    let asked = PrintDialog {
        preview: Some(PrintPreview::Live),
        ..desk.dialog(title.clone(), None, &preset).await
    };
    let answer = ask_noting(
        &desk.queue,
        String::new(),
        "",
        PortalKind::Print(asked),
        |id| {
            desk.previews.show(id, Source::WebPage(Arc::clone(page)));
            *dialog.lock().unwrap() = Some(id);
            // Gone while CUPS was asked for its printers.
            if page.has_ended() {
                desk.queue.withdraw(id);
            }
        },
    )
    .await;
    let shown = *dialog.lock().unwrap();
    let drawn = shown.and_then(|id| desk.previews.hide(id));
    page.end(match chosen(answer) {
        Ok(chosen) => {
            *last.lock().unwrap() = after(&chosen);
            finish(desk, page, chosen, drawn, title).await
        }
        Err(_) => Ended::Canceled,
    });
}

/// Send `page` where the user chose, drawn for it unless `drawn` already is.
async fn finish(
    desk: &Desk,
    page: &Arc<WebPage>,
    chosen: Chosen,
    drawn: Option<(Layout, Document)>,
    title: String,
) -> Ended {
    let layout = Layout::of(&chosen.options);
    let (layout, options) = match &chosen.destination {
        // CUPS picks the pages.
        Destination::Printer(_) | Destination::Preview(_) => (layout, chosen.options),
        Destination::File(_) => (
            Layout {
                pages: chosen.options.pages.clone(),
                ..layout
            },
            PrintOptions {
                pages: Vec::new(),
                ..chosen.options
            },
        ),
    };
    let document = match drawn {
        Some((drawn, document)) if drawn == layout => Ok(document),
        _ => {
            let page = Arc::clone(page);
            crate::off_thread(move || page.draw(layout)).await
        }
    };
    match document {
        Ok(document) => {
            let chosen = Chosen {
                destination: chosen.destination,
                options,
            };
            if desk.send(chosen, title, document).await {
                Ended::Printed
            } else {
                Ended::Failed
            }
        }
        // The page went as it was drawn.
        Err(Undrawn::Superseded) => Ended::Canceled,
        Err(why) => {
            tracing::error!(%why, "a web page was not printed");
            Ended::Failed
        }
    }
}

/// Where the next page starts, after `chosen`.
fn after(chosen: &Chosen) -> Preset {
    let printer = match &chosen.destination {
        Destination::Printer(printer) => Some(printer.clone()),
        Destination::Preview(printer) => printer.clone(),
        Destination::File(_) => None,
    };
    Preset::after(printer, &chosen.options)
}

/// `document` in a pipe, written as the engine reads it.
fn piped(document: Document) -> std::io::Result<StdFd> {
    let (read, mut write) = std::io::pipe()?;
    // An engine that stops reading gave up on it.
    thread::spawn(move || write.write_all(&document));
    Ok(read.into())
}
