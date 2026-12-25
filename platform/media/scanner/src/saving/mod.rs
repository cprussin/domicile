//! Makes files of scanned pages: small ones, with their text found.
//!
//! A page is made ready once, when the app asks for its size, and kept until
//! the files are saved.

mod bitmap;
pub(crate) mod color;
mod direction;
mod files;
mod image;
mod jbig2;
mod jpeg;
mod layers;
mod lock;
mod moment;
mod objects;
mod pack;
mod paper;
mod pdf;
mod postscript;
mod text;
mod tiff;
mod unseen_font;

use std::collections::HashMap;
use std::fs::File;
use std::io::{BufReader, ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::rc::Rc;

use thiserror::Error;

use crate::picture::{BadPicture, Picture};
use crate::wire::{
    Clash, ColorSpace, Compression, FileToSave, Format, Making, PageToSave, ScannerReply, Shrink,
    TextRead, Trouble, Turns,
};
use files::{place, Placed};
use image::BadImage;
use jpeg::BadJpeg;
use text::Text;
pub use text::{upright, BadReading};

/// The most kept of pages made ready. Pages past it are made again to save.
const MOST_KEPT: usize = 256 << 20;

/// Makes pages ready, and files of them.
#[derive(Default)]
pub struct Saver {
    /// How the pages in `ready` were made.
    how: Option<How>,
    ready: HashMap<Place, Rc<Ready>>,
    texts: HashMap<(Place, String), (TextRead, Rc<Text>)>,
}

/// The part of [`Making`] that changes a page.
#[derive(Clone, Debug, PartialEq)]
pub struct How {
    pub format: Format,
    pub quality: u8,
    pub shrink: Shrink,
    pub compression: Compression,
    pub deep: bool,
    pub color_space: ColorSpace,
    pub embed_profile: bool,
    pub archive: bool,
}

/// A page as it is turned.
type Place = (PathBuf, Turns);

/// A page ready to go in a file.
struct Ready {
    made: Made,
    /// What the page would take as a picture alone, hardly shrunk.
    plain_bytes: usize,
}

enum Made {
    Pdf(Rc<pdf::Sheet>),
    Tiff(Rc<tiff::Sheet>),
    Postscript(Rc<postscript::Sheet>),
    /// The whole file.
    File(Vec<u8>),
    /// Its words alone.
    Text,
}

#[derive(Debug, Error)]
pub enum SaveError {
    #[error(transparent)]
    Picture(#[from] BadPicture),
    #[error("{0}")]
    File(#[from] std::io::Error),
    #[error(transparent)]
    Image(#[from] BadImage),
    #[error(transparent)]
    Jpeg(#[from] BadJpeg),
    #[error(transparent)]
    Text(#[from] BadReading),
    #[error("Tesseract, which reads the text, is not installed")]
    NoReader,
    #[error("Tesseract has no data for the language the text is in")]
    NoLanguage,
    #[error("one page goes in a file of this format, and {0} were asked for")]
    Pages(usize),
}

impl SaveError {
    pub fn trouble(&self) -> Trouble {
        match self {
            Self::File(why) => match why.kind() {
                ErrorKind::StorageFull | ErrorKind::QuotaExceeded => Trouble::DiskFull,
                ErrorKind::PermissionDenied | ErrorKind::ReadOnlyFilesystem => {
                    Trouble::FolderClosed
                }
                _ => Trouble::Other,
            },
            Self::Picture(_)
            | Self::Image(_)
            | Self::Jpeg(_)
            | Self::Text(_)
            | Self::NoReader
            | Self::NoLanguage
            | Self::Pages(_) => Trouble::Other,
        }
    }
}

impl Saver {
    /// Makes `page` ready, and says what it will add to its file.
    pub fn prepare(
        &mut self,
        page: &PageToSave,
        making: &Making,
    ) -> Result<ScannerReply, SaveError> {
        let ready = self.ready(page, making)?;
        let (read, text) = self.text(page, making)?;
        Ok(ScannerReply::Prepared {
            bytes: ready.made.bytes(&text) as u64,
            plain_bytes: ready.plain_bytes as u64,
            text: read,
            first_line: text.first_line(),
        })
    }

    /// Makes `files`.
    pub fn save(
        &mut self,
        files: &[FileToSave],
        making: &Making,
        clash: Clash,
    ) -> Result<ScannerReply, SaveError> {
        // Read first, as putting files in place only borrows.
        let mut pages = Vec::with_capacity(files.len());
        for file in files {
            let made: Result<Vec<_>, SaveError> = file
                .pages
                .iter()
                .map(|page| {
                    let ready = self.ready(page, making)?;
                    let (read, text) = self.text(page, making)?;
                    match (making.format, read) {
                        (Format::Text, TextRead::NoReader) => Err(SaveError::NoReader),
                        (Format::Text, TextRead::NoLanguage) => Err(SaveError::NoLanguage),
                        _ => Ok((ready, text)),
                    }
                })
                .collect();
            pages.push(made?);
        }
        let paths: Vec<PathBuf> = files.iter().map(|file| file.path.clone()).collect();
        let placed = place(&paths, clash, |index, output| {
            write(output, &paths[index], &pages[index], making)
        })?;
        Ok(match placed {
            Placed::All(files) => ScannerReply::Saved { files },
            Placed::Taken(paths) => ScannerReply::NameTaken { paths },
        })
    }

    /// Forgets the page at `path`, which is gone.
    pub fn forget(&mut self, path: &Path) {
        self.ready.retain(|(of, _), _| of != path);
        self.texts.retain(|((of, _), _), _| of != path);
    }

    fn ready(&mut self, page: &PageToSave, making: &Making) -> Result<Rc<Ready>, SaveError> {
        let how = How::of(making);
        if self.how.as_ref() != Some(&how) {
            self.ready.clear();
            self.how = Some(how.clone());
        }
        let place = (page.path.clone(), page.turns);
        if let Some(ready) = self.ready.get(&place) {
            Ok(Rc::clone(ready))
        } else {
            let ready = Rc::new(made(&open(page)?, page.dpi, &how)?);
            let kept: usize = self.ready.values().map(|ready| ready.made.kept()).sum();
            if kept + ready.made.kept() <= MOST_KEPT {
                self.ready.insert(place, Rc::clone(&ready));
            }
            Ok(ready)
        }
    }

    /// The page's text, if `making` asks for it.
    fn text(
        &mut self,
        page: &PageToSave,
        making: &Making,
    ) -> Result<(TextRead, Rc<Text>), SaveError> {
        match &making.language {
            None => Ok((TextRead::NotAsked, Rc::default())),
            Some(language) => {
                let place = ((page.path.clone(), page.turns), language.clone());
                if let Some((read, text)) = self.texts.get(&place) {
                    Ok((*read, Rc::clone(text)))
                } else {
                    let (read, text) = text::read(&open(page)?, page.dpi, language)?;
                    let text = Rc::new(text);
                    // Tesseract may be installed by the next time.
                    if read == TextRead::Read {
                        self.texts.insert(place, (read, Rc::clone(&text)));
                    }
                    Ok((read, text))
                }
            }
        }
    }
}

impl How {
    fn of(making: &Making) -> Self {
        Self {
            format: making.format,
            quality: making.quality,
            shrink: making.shrink,
            compression: making.compression,
            deep: making.deep,
            color_space: making.color_space,
            embed_profile: making.embed_profile,
            archive: making.archive,
        }
    }
}

impl Made {
    /// What the page adds to its file.
    fn bytes(&self, text: &Text) -> usize {
        match self {
            Self::Pdf(sheet) => sheet.bytes(text),
            Self::Tiff(sheet) => sheet.bytes(),
            Self::Postscript(sheet) => sheet.bytes(),
            Self::File(bytes) => bytes.len(),
            Self::Text => text.plain().len(),
        }
    }

    /// The memory it takes.
    fn kept(&self) -> usize {
        self.bytes(&Text::default())
    }
}

fn open(page: &PageToSave) -> Result<Picture, SaveError> {
    let file = File::open(&page.path)?;
    Ok(Picture::read_png(BufReader::new(file))?.turned(page.turns))
}

fn made(page: &Picture, dpi: f64, how: &How) -> Result<Ready, SaveError> {
    let plain_bytes = plain_bytes(page, dpi, how)?;
    let page = &color::converted(page.clone(), how.color_space);
    let made = match how.format {
        Format::Pdf => Made::Pdf(Rc::new(pdf::sheet(page, dpi, how)?)),
        Format::Tiff => Made::Tiff(Rc::new(tiff::sheet(page, dpi, how))),
        Format::Postscript => Made::Postscript(Rc::new(postscript::sheet(page, dpi, how)?)),
        Format::Jpeg => Made::File(image::jpeg(page, dpi, how)?),
        Format::Png => Made::File(image::png(page, dpi, how)?),
        Format::Webp => Made::File(image::webp(page, how)?),
        Format::Pnm => Made::File(image::pnm(page, how)),
        Format::Text => Made::Text,
    };
    Ok(Ready { made, plain_bytes })
}

/// What `page` takes as most scanner programs save it.
fn plain_bytes(page: &Picture, dpi: f64, how: &How) -> Result<usize, BadJpeg> {
    if page.is_black_and_white() {
        let row = page.width() as usize;
        let samples = page.samples();
        let bitmap = bitmap::Bitmap::new(row, page.height() as usize, |x, y| {
            samples[y * row + x] == 0
        });
        Ok(pack::zipped(bitmap.bytes()).len())
    } else {
        match how.format {
            Format::Pdf | Format::Jpeg | Format::Postscript | Format::Text => Ok(jpeg::packed(
                &jpeg::Pixels {
                    width: page.width() as usize,
                    height: page.height() as usize,
                    gray: page.is_gray(),
                    bytes: &page.bytes(),
                },
                &jpeg::Packing {
                    quality: 90,
                    soft_color: false,
                    dpi,
                    profile: None,
                },
            )?
            .len()),
            Format::Png | Format::Tiff | Format::Webp | Format::Pnm => {
                Ok(page.samples().len() * if how.deep { 2 } else { 1 })
            }
        }
    }
}

/// Writes one file of `pages`.
fn write(
    output: &mut impl Write,
    path: &Path,
    pages: &[(Rc<Ready>, Rc<Text>)],
    making: &Making,
) -> Result<(), SaveError> {
    let title = if making.title.is_empty() {
        path.file_stem()
            .map(|stem| stem.to_string_lossy().into_owned())
            .unwrap_or_default()
    } else {
        making.title.clone()
    };
    let mut pdfs = Vec::new();
    let mut tiffs = Vec::new();
    let mut postscripts = Vec::new();
    let mut whole = Vec::new();
    for (ready, text) in pages {
        match &ready.made {
            Made::Pdf(sheet) => pdfs.push((Rc::clone(sheet), Rc::clone(text))),
            Made::Tiff(sheet) => tiffs.push(Rc::clone(sheet)),
            Made::Postscript(sheet) => postscripts.push(Rc::clone(sheet)),
            Made::File(bytes) => whole.push(bytes),
            Made::Text => {}
        }
    }
    match making.format {
        Format::Pdf => pdf::write(output, &pdfs, &title, making)?,
        Format::Tiff => tiff::write(output, &tiffs)?,
        Format::Postscript => postscript::write(output, &postscripts, &title, making.paper)?,
        Format::Text => {
            let texts: Vec<String> = pages.iter().map(|(_, text)| text.plain()).collect();
            output.write_all(texts.join("\n").as_bytes())?;
        }
        Format::Jpeg | Format::Png | Format::Webp | Format::Pnm => match whole.as_slice() {
            [bytes] => output.write_all(bytes)?,
            pages => return Err(SaveError::Pages(pages.len())),
        },
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::wire::Paper;

    pub fn making() -> Making {
        Making {
            format: Format::Pdf,
            quality: 80,
            shrink: Shrink::Balanced,
            compression: Compression::Automatic,
            language: None,
            deep: false,
            color_space: ColorSpace::Srgb,
            embed_profile: false,
            archive: false,
            paper: Paper::Scan,
            title: String::new(),
            author: String::new(),
            password: String::new(),
        }
    }

    pub fn how(format: Format) -> How {
        How::of(&Making { format, ..making() })
    }
}
