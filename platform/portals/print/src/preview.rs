//! The pages a print dialog shows.
//!
//! The engine draws them, as it holds the desktop's one sandboxed PDF reader:
//! it turns a PDF into [`Raster`], and draws a web page as a PDF again for
//! each paper and orientation. It asks for each piece of work and brings it
//! back (see [`crate::engine`]), so this keeps what waits for it. The shell
//! asks through [`Previews::draw`] and [`Previews::page`], which block.

use std::collections::{HashMap, VecDeque};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use domicile_host::data_url::data_url;
use domicile_host::system::PrintPages;
use domicile_portal::reply::{reply, Replier, Reply};
use domicile_protocol::{
    Orientation, PageRange, PrintOptions, PrintedPage, SystemError, SystemErrorKind,
};

use crate::print_media::Paper;
use crate::raster::Raster;

/// How long the engine has to draw or convert a document, however long.
const PATIENCE: Duration = Duration::from_secs(120);

/// Dots an inch of a page's picture: sharp where the dialog zooms in on one.
const DPI: u32 = 150;

/// Letter, for a printer that names no paper.
const LETTER: Paper = Paper {
    name: String::new(),
    width_mm: 215.9,
    height_mm: 279.4,
};

/// How a document is laid out: what its pages look like, of
/// [`PrintOptions`]. The printer does the rest.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Layout {
    /// The paper upright, in micrometers.
    pub width_um: u32,
    pub height_um: u32,
    /// Whether the document runs along the paper's long side.
    pub landscape: bool,
    /// Empty for every page.
    pub pages: Vec<PageRange>,
}

impl Layout {
    /// Every page, as `options` lay it out.
    pub fn of(options: &PrintOptions) -> Layout {
        let paper = options
            .media
            .as_deref()
            .and_then(Paper::of)
            .unwrap_or(LETTER);
        let um = |mm: f64| (mm * 1000.0).round() as u32;
        Layout {
            width_um: um(paper.width_mm),
            height_um: um(paper.height_mm),
            landscape: matches!(
                options.orientation,
                Some(Orientation::Landscape | Orientation::ReverseLandscape)
            ),
            pages: Vec::new(),
        }
    }

    /// A page's picture, in pixels.
    fn picture(&self) -> (u32, u32) {
        let pixels = |um: u32| (f64::from(um) / 25_400.0 * f64::from(DPI)).round() as u32;
        let (width, height) = (pixels(self.width_um), pixels(self.height_um));
        if self.landscape {
            (height, width)
        } else {
            (width, height)
        }
    }
}

/// A PDF.
pub type Document = Arc<Vec<u8>>;

/// Why there are no pages.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum Undrawn {
    /// The shell asked again, or its dialog closed.
    #[error("another drawing was asked for, or the dialog closed")]
    Superseded,
    #[error("only a PDF can be shown")]
    NotAPdf,
    /// The engine could not, in its own words.
    #[error("the engine drew no pages: {0}")]
    Engine(String),
    #[error("the engine drew no pages in time")]
    TimedOut,
}

/// What waits for the engine, and its answer.
struct Ask<T, U> {
    what: T,
    answer: Sender<Result<U, Undrawn>>,
}

/// The engine's answer to an [`Ask`].
type Answer<U> = Receiver<Result<U, Undrawn>>;

fn ask<T, U>(what: T) -> (Ask<T, U>, Answer<U>) {
    let (answer, answered) = channel();
    (Ask { what, answer }, answered)
}

/// Wait for the engine. An ask dropped unanswered was superseded.
fn wait<U>(answer: Answer<U>) -> Result<U, Undrawn> {
    answer.recv_timeout(PATIENCE).unwrap_or_else(|why| {
        Err(match why {
            RecvTimeoutError::Timeout => Undrawn::TimedOut,
            RecvTimeoutError::Disconnected => Undrawn::Superseded,
        })
    })
}

/// How a web page's print ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Ended {
    Printed,
    Canceled,
    Failed,
}

/// What the engine does next for a page it prints.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Next {
    Draw(Layout),
    End(Ended),
}

/// A web page being printed, which the engine draws for each layout asked
/// for. One at a time: a later layout replaces one it has not started.
#[derive(Default)]
pub struct WebPage(Mutex<Drawing>);

#[derive(Default)]
struct Drawing {
    /// The engine, waiting for what is next.
    engine: Option<Replier<Next>>,
    /// The engine, waiting for the end, which may come as it draws.
    watching: Option<Replier<Ended>>,
    /// Not started.
    wanted: Option<Ask<Layout, Document>>,
    /// Under way.
    started: Option<Ask<(), Document>>,
    ended: Option<Ended>,
}

impl WebPage {
    /// Draw it as `layout`. Blocks until the engine has.
    pub fn draw(&self, layout: Layout) -> Result<Document, Undrawn> {
        let (ask, answer) = ask(layout);
        self.change(|drawing| {
            if drawing.ended.is_none() {
                drawing.wanted = Some(ask);
            }
        });
        wait(answer)
    }

    /// The engine drew what it was last told to, if anything, and waits for
    /// what is next.
    pub fn next(&self, drawn: Option<Result<Document, Undrawn>>) -> Reply<Next> {
        let (engine, next) = reply();
        self.change(|drawing| {
            if let (Some(started), Some(drawn)) = (drawing.started.take(), drawn) {
                // Whoever asked may have stopped waiting.
                let _ = started.answer.send(drawn);
            }
            drawing.engine = Some(engine);
        });
        next
    }

    /// The engine waits for the end, whatever else it does.
    pub fn over(&self) -> Reply<Ended> {
        let (engine, over) = reply();
        self.change(|drawing| drawing.watching = Some(engine));
        over
    }

    pub fn has_ended(&self) -> bool {
        self.0.lock().unwrap().ended.is_some()
    }

    /// It is done, and the engine is told how.
    pub fn end(&self, ended: Ended) {
        self.change(|drawing| {
            drawing.wanted = None;
            drawing.started = None;
            drawing.ended.get_or_insert(ended);
        });
    }

    /// Apply `change`, then give a waiting engine what is next.
    fn change(&self, change: impl FnOnce(&mut Drawing)) {
        let mut drawing = self.0.lock().unwrap();
        change(&mut drawing);
        if let Some(ended) = drawing.ended {
            if let Some(watching) = drawing.watching.take() {
                watching.send(ended);
            }
        }
        if drawing.engine.is_some() {
            let next = match drawing.ended {
                Some(ended) => Some(Next::End(ended)),
                None => drawing.wanted.take().map(|wanted| {
                    drawing.started = Some(Ask {
                        what: (),
                        answer: wanted.answer,
                    });
                    Next::Draw(wanted.what)
                }),
            };
            if let Some(next) = next {
                drawing.engine.take().expect("it is waiting").send(next);
            }
        }
    }
}

/// A PDF for the engine to turn into [`Raster`].
#[derive(Debug, Clone)]
pub struct Conversion {
    /// What the engine names it by when it brings it back.
    pub id: u32,
    pub document: Document,
    /// A page's picture, in pixels.
    pub size: (u32, u32),
    pub dpi: u32,
}

/// The PDFs the engine turns into pictures, one after the other.
#[derive(Default)]
struct Converter {
    last: u32,
    /// Whether an engine has asked for work, and so can do it.
    served: bool,
    engine: Option<Replier<Conversion>>,
    waiting: VecDeque<Ask<Conversion, Raster>>,
    started: Option<Ask<u32, Raster>>,
}

impl Converter {
    fn hand_over(&mut self) {
        if self.engine.is_some() {
            if let Some(ask) = self.waiting.pop_front() {
                let engine = self.engine.take().expect("it is waiting");
                self.started = Some(Ask {
                    what: ask.what.id,
                    answer: ask.answer,
                });
                engine.send(ask.what);
            }
        }
    }
}

/// Where a dialog's pages come from.
#[derive(Clone)]
pub enum Source {
    WebPage(Arc<WebPage>),
    Document(Document),
}

/// A dialog whose pages can be seen.
struct Shown {
    source: Source,
    /// The last drawing asked for.
    asked: u32,
    drawn: Option<Drawn>,
}

/// A drawing the shell has.
#[derive(Clone)]
struct Drawn {
    id: u32,
    layout: Layout,
    document: Document,
    raster: Arc<Raster>,
}

/// The print dialogs' pages.
#[derive(Default)]
pub struct Previews {
    converter: Mutex<Converter>,
    /// By dialog, a `PortalRequest`'s id.
    shown: Mutex<HashMap<u32, Shown>>,
}

impl Previews {
    /// Whether an engine is there to draw pages.
    pub fn available(&self) -> bool {
        self.converter.lock().unwrap().served
    }

    /// `dialog` shows `source`'s pages until [`Self::hide`].
    pub fn show(&self, dialog: u32, source: Source) {
        self.shown.lock().unwrap().insert(
            dialog,
            Shown {
                source,
                asked: 0,
                drawn: None,
            },
        );
    }

    /// `dialog` closed. Returns its document as last drawn, if it was.
    pub fn hide(&self, dialog: u32) -> Option<(Layout, Document)> {
        self.shown
            .lock()
            .unwrap()
            .remove(&dialog)
            .and_then(|shown| shown.drawn)
            .map(|drawn| (drawn.layout, drawn.document))
    }
}

impl PrintPages for Previews {
    fn draw(
        &self,
        dialog: u32,
        options: &PrintOptions,
    ) -> Result<(u32, Vec<PrintedPage>), SystemError> {
        let layout = Layout::of(options);
        let (source, asked, kept) = {
            let mut shown = self.shown.lock().unwrap();
            let shown = shown.get_mut(&dialog).ok_or_else(|| no_pages(dialog))?;
            shown.asked += 1;
            // A finished document is the same in every layout.
            let kept = shown.drawn.clone().filter(|drawn| {
                drawn.layout == layout || matches!(shown.source, Source::Document(_))
            });
            (shown.source.clone(), shown.asked, kept)
        };
        let drawn = match kept {
            Some(kept) => kept,
            None => {
                let drawn = self.drawn(asked, source, layout).map_err(undrawn)?;
                let mut shown = self.shown.lock().unwrap();
                let shown = shown
                    .get_mut(&dialog)
                    .filter(|shown| shown.asked == asked)
                    .ok_or_else(|| undrawn(Undrawn::Superseded))?;
                shown.drawn = Some(drawn.clone());
                drawn
            }
        };
        Ok((drawn.id, drawn.raster.pages()))
    }

    fn page(&self, dialog: u32, document: u32, page: u32) -> Result<String, SystemError> {
        let raster = self
            .shown
            .lock()
            .unwrap()
            .get(&dialog)
            .and_then(|shown| shown.drawn.as_ref())
            .filter(|drawn| drawn.id == document)
            .map(|drawn| Arc::clone(&drawn.raster));
        raster
            .and_then(|raster| raster.png(page))
            .map(|png| data_url("image/png", &png))
            .ok_or_else(|| no_pages(dialog))
    }
}

impl Previews {
    fn drawn(&self, id: u32, source: Source, layout: Layout) -> Result<Drawn, Undrawn> {
        let document = match source {
            Source::WebPage(page) => page.draw(layout.clone())?,
            Source::Document(document) => document,
        };
        let raster = Arc::new(self.convert(Arc::clone(&document), layout.picture())?);
        Ok(Drawn {
            id,
            layout,
            document,
            raster,
        })
    }

    /// Turn `document` into pictures of `size`. Blocks until the engine has.
    fn convert(&self, document: Document, size: (u32, u32)) -> Result<Raster, Undrawn> {
        if !is_pdf(&document) {
            return Err(Undrawn::NotAPdf);
        }
        let answer = {
            let mut converter = self.converter.lock().unwrap();
            converter.last += 1;
            let (ask, answer) = ask(Conversion {
                id: converter.last,
                document,
                size,
                dpi: DPI,
            });
            converter.waiting.push_back(ask);
            converter.hand_over();
            answer
        };
        wait(answer)
    }

    /// The engine waits for a PDF to convert. One it had started and did not
    /// bring back, as an engine that crashed did not, is given up on.
    pub fn next_conversion(&self) -> Reply<Conversion> {
        let (engine, next) = reply();
        let mut converter = self.converter.lock().unwrap();
        converter.served = true;
        converter.started = None;
        converter.engine = Some(engine);
        converter.hand_over();
        next
    }

    /// The engine converted `id`, or says why not. One given up on is
    /// dropped.
    pub fn converted(&self, id: u32, converted: Result<Vec<u8>, String>) {
        let started = self
            .converter
            .lock()
            .unwrap()
            .started
            .take_if(|started| started.what == id);
        if let Some(started) = started {
            let read = converted.map_err(Undrawn::Engine).and_then(|raster| {
                Raster::read(raster).map_err(|why| Undrawn::Engine(why.to_string()))
            });
            // Whoever asked may have stopped waiting.
            let _ = started.answer.send(read);
        }
    }
}

/// Whether `document` is a PDF.
pub fn is_pdf(document: &[u8]) -> bool {
    document.starts_with(b"%PDF-")
}

fn no_pages(dialog: u32) -> SystemError {
    SystemError {
        kind: SystemErrorKind::NotFound,
        message: format!("print dialog {dialog} has no such pages"),
    }
}

fn undrawn(why: Undrawn) -> SystemError {
    SystemError {
        kind: match why {
            Undrawn::Superseded => SystemErrorKind::Canceled,
            Undrawn::NotAPdf | Undrawn::Engine(_) | Undrawn::TimedOut => SystemErrorKind::Other,
        },
        message: why.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread;

    use crate::raster::testing::blank;

    fn options(media: &str, orientation: Orientation) -> PrintOptions {
        PrintOptions {
            media: Some(media.into()),
            copies: 1,
            sides: None,
            color_mode: None,
            orientation: Some(orientation),
            quality: None,
            pages: Vec::new(),
        }
    }

    fn a4() -> PrintOptions {
        options("iso_a4_210x297mm", Orientation::Portrait)
    }

    fn pdf(words: &str) -> Document {
        Arc::new(format!("%PDF-{words}").into_bytes())
    }

    /// An engine that turns each PDF into two pages, until `previews` goes.
    fn converting(previews: &Arc<Previews>) -> Receiver<Conversion> {
        let (told, conversions) = channel();
        let next = previews.next_conversion();
        let previews = Arc::downgrade(previews);
        thread::spawn(move || {
            let mut next = next;
            while let Some(conversion) = zbus::block_on(next) {
                let Some(previews) = previews.upgrade() else {
                    break;
                };
                let id = conversion.id;
                // First, so whoever sees the pages can look it up.
                let _ = told.send(conversion);
                previews.converted(id, Ok(blank(2, 5, 7)));
                next = previews.next_conversion();
            }
        });
        conversions
    }

    #[test]
    fn a_documents_pages_are_drawn_once_for_every_option() {
        let previews = Arc::new(Previews::default());
        assert!(!previews.available(), "no engine asked for work");
        let conversions = converting(&previews);
        assert!(previews.available());
        previews.show(4, Source::Document(pdf("report")));

        let (document, pages) = previews.draw(4, &a4()).expect("drawn");

        let page = PrintedPage {
            width: 5,
            height: 7,
        };
        assert_eq!(pages, [page; 2]);
        let converted = conversions.recv().expect("one conversion");
        assert_eq!(converted.document, pdf("report"));
        assert_eq!((converted.size, converted.dpi), ((1240, 1754), 150));
        assert!(previews
            .page(4, document, 2)
            .expect("page 2")
            .starts_with("data:image/png;base64,"));
        assert_eq!(
            previews.page(4, document, 3).map_err(|why| why.kind),
            Err(SystemErrorKind::NotFound)
        );
        let landscape = options("iso_a4_210x297mm", Orientation::Landscape);
        assert_eq!(previews.draw(4, &landscape), Ok((document, pages)));
        assert!(conversions.try_recv().is_err(), "nothing new to draw");
    }

    #[test]
    fn a_web_page_is_drawn_again_for_another_layout() {
        let previews = Arc::new(Previews::default());
        let conversions = converting(&previews);
        let page = Arc::new(WebPage::default());
        previews.show(4, Source::WebPage(Arc::clone(&page)));
        let engine = {
            let page = Arc::clone(&page);
            thread::spawn(move || {
                let mut layouts = Vec::new();
                let mut drawn = None;
                loop {
                    match zbus::block_on(page.next(drawn)).expect("something next") {
                        Next::Draw(layout) => {
                            drawn = Some(Ok(pdf(if layout.landscape { "wide" } else { "tall" })));
                            layouts.push(layout);
                        }
                        Next::End(ended) => break (layouts, ended),
                    }
                }
            })
        };

        let (tall, _) = previews.draw(4, &a4()).expect("drawn");
        let two_sided = PrintOptions { copies: 2, ..a4() };
        assert_eq!(
            previews.draw(4, &two_sided).map(|(document, _)| document),
            Ok(tall),
            "copies lay nothing out"
        );
        let landscape = options("iso_a4_210x297mm", Orientation::Landscape);
        let (wide, _) = previews.draw(4, &landscape).expect("drawn");
        assert_ne!(tall, wide);
        assert!(previews.page(4, tall, 1).is_err(), "it was replaced");
        assert_eq!(
            previews.hide(4),
            Some((Layout::of(&landscape), pdf("wide")))
        );
        page.end(Ended::Printed);

        let (layouts, ended) = engine.join().expect("the engine ended");
        assert_eq!(layouts, [Layout::of(&a4()), Layout::of(&landscape)]);
        assert_eq!(ended, Ended::Printed);
        let sizes: Vec<_> = conversions.try_iter().map(|made| made.size).collect();
        assert_eq!(sizes, [(1240, 1754), (1754, 1240)]);
    }

    /// The user goes through papers faster than the engine draws.
    #[test]
    fn a_layout_replaced_before_it_started_is_never_drawn() {
        let page = Arc::new(WebPage::default());
        let drawing = |layout: Layout| {
            let page = Arc::clone(&page);
            thread::spawn(move || page.draw(layout))
        };
        let wanted = |media: &str| Layout::of(&options(media, Orientation::Portrait));
        let waits = |media: &str| {
            while page
                .0
                .lock()
                .unwrap()
                .wanted
                .as_ref()
                .is_none_or(|ask| ask.what != wanted(media))
            {
                thread::yield_now();
            }
        };
        let first = drawing(wanted("iso_a4_210x297mm"));
        waits("iso_a4_210x297mm");
        let second = drawing(wanted("iso_a5_148x210mm"));
        waits("iso_a5_148x210mm");

        assert_eq!(first.join().unwrap(), Err(Undrawn::Superseded));
        assert_eq!(
            zbus::block_on(page.next(None)),
            Some(Next::Draw(wanted("iso_a5_148x210mm")))
        );
        page.end(Ended::Canceled);
        assert_eq!(second.join().unwrap(), Err(Undrawn::Superseded));
        assert_eq!(
            zbus::block_on(page.next(Some(Ok(pdf("late"))))),
            Some(Next::End(Ended::Canceled))
        );
        assert_eq!(
            page.draw(wanted("iso_a4_210x297mm")),
            Err(Undrawn::Superseded),
            "nothing is drawn for a page that ended"
        );
    }

    #[test]
    fn a_page_that_ends_as_it_is_drawn_tells_the_engine_at_once() {
        let page = Arc::new(WebPage::default());
        let over = page.over();
        let drawing = {
            let page = Arc::clone(&page);
            thread::spawn(move || page.draw(Layout::of(&a4())))
        };
        assert_eq!(
            zbus::block_on(page.next(None)),
            Some(Next::Draw(Layout::of(&a4())))
        );

        page.end(Ended::Canceled);

        assert_eq!(zbus::block_on(over), Some(Ended::Canceled));
        assert_eq!(drawing.join().unwrap(), Err(Undrawn::Superseded));
        assert_eq!(
            zbus::block_on(page.over()),
            Some(Ended::Canceled),
            "one that asks late is told too"
        );
    }

    #[test]
    fn a_document_that_cannot_be_drawn_says_why() {
        let previews = Arc::new(Previews::default());
        previews.show(1, Source::Document(Arc::new(b"%!PS".to_vec())));
        assert_eq!(
            previews.draw(1, &a4()).map_err(|why| why.message),
            Err("only a PDF can be shown".into())
        );

        previews.show(2, Source::Document(pdf("broken")));
        let next = previews.next_conversion();
        let engine = {
            let previews = Arc::clone(&previews);
            thread::spawn(move || {
                let work = zbus::block_on(next).expect("work");
                previews.converted(work.id + 1, Ok(blank(1, 1, 1)));
                previews.converted(work.id, Err("not a readable PDF".into()));
            })
        };
        assert_eq!(
            previews.draw(2, &a4()).map_err(|why| why.message),
            Err("the engine drew no pages: not a readable PDF".into())
        );
        engine.join().expect("the engine answered");

        assert_eq!(
            previews.draw(9, &a4()).map_err(|why| why.kind),
            Err(SystemErrorKind::NotFound)
        );
    }

    /// An engine that crashed asks afresh when it is back.
    #[test]
    fn a_conversion_the_engine_never_brought_back_is_given_up_on() {
        let previews = Arc::new(Previews::default());
        let next = previews.next_conversion();
        previews.show(1, Source::Document(pdf("crash")));
        let drawing = {
            let previews = Arc::clone(&previews);
            thread::spawn(move || previews.draw(1, &a4()))
        };
        assert!(zbus::block_on(next).is_some());

        let _next = previews.next_conversion();

        assert_eq!(
            drawing.join().unwrap().map_err(|why| why.kind),
            Err(SystemErrorKind::Canceled)
        );
    }
}
