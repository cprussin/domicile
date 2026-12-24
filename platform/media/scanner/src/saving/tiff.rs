//! TIFFs of any number of pages, with nothing lost.

use std::io::{Error, ErrorKind, Write};
use std::rc::Rc;

use super::bitmap::Bitmap;
use super::color::profile;
use super::pack::{differences, samples, Shades};
use super::How;
use crate::picture::Picture;
use crate::wire::Compression;

/// A page ready to go in a TIFF.
pub struct Sheet {
    tags: Vec<(u16, Value)>,
    bytes: Vec<u8>,
}

#[derive(Clone)]
enum Value {
    Short(Vec<u16>),
    Long(u32),
    /// Dots an inch, as a fraction.
    Ratio(u32, u32),
    Bytes(Vec<u8>),
}

/// Makes a page ready.
pub fn sheet(page: &Picture, dpi: f64, how: &How) -> Sheet {
    let (width, height) = (page.width(), page.height());
    let shades = Shades::of(how.compression);
    let code = match shades {
        Shades::Plain => 1,
        Shades::Lzw => 5,
        Shades::Zip => 8,
    };
    let (mut tags, bytes) = if page.is_black_and_white() {
        let row = width as usize;
        let samples = page.samples();
        let bitmap = Bitmap::new(row, height as usize, |x, y| samples[y * row + x] == 0);
        let (code, black_is_one, bytes) = match how.compression {
            // TIFF has no JBIG2.
            Compression::Automatic | Compression::Jbig2 | Compression::Fax => {
                (4, true, bitmap.as_fax())
            }
            Compression::None | Compression::Zip | Compression::Lzw => {
                (code, false, shades.packed(bitmap.white_set()))
            }
        };
        let tags = vec![
            (BITS, Value::Short(vec![1])),
            (COMPRESSION, Value::Short(vec![code])),
            (COLORS, Value::Short(vec![u16::from(!black_is_one)])),
            (SAMPLES, Value::Short(vec![1])),
        ];
        (tags, bytes)
    } else {
        let channels = if page.is_gray() { 1 } else { 3 };
        let bits = if how.deep { 16 } else { 8 };
        let (bytes, predictor) = match shades {
            Shades::Plain => (samples(page, how.deep), 1),
            Shades::Zip | Shades::Lzw => (differences(page, how.deep), 2),
        };
        let mut tags = vec![
            (BITS, Value::Short(vec![bits; channels])),
            (COMPRESSION, Value::Short(vec![code])),
            (
                COLORS,
                Value::Short(vec![if page.is_gray() { 1 } else { 2 }]),
            ),
            (
                SAMPLES,
                Value::Short(vec![u16::try_from(channels).expect("one or three")]),
            ),
            (PREDICTOR, Value::Short(vec![predictor])),
        ];
        if how.embed_profile {
            tags.push((
                PROFILE,
                Value::Bytes(profile(how.color_space, page.is_gray())),
            ));
        }
        (tags, shades.packed(bytes))
    };
    let dpi = Value::Ratio((dpi * 100.0).round() as u32, 100);
    tags.extend([
        (WIDTH, Value::Long(width)),
        (HEIGHT, Value::Long(height)),
        // All rows in one strip.
        (STRIP_ROWS, Value::Long(height)),
        (ACROSS_DPI, dpi.clone()),
        (DOWN_DPI, dpi),
    ]);
    Sheet { tags, bytes }
}

impl Sheet {
    pub fn bytes(&self) -> usize {
        self.bytes.len() + self.tags.len() * 12 + 40
    }
}

/// Writes a TIFF of `pages`.
pub fn write(mut output: impl Write, pages: &[Rc<Sheet>]) -> std::io::Result<()> {
    // Large numbers first, as in deep samples.
    let mut before = b"MM\0*".to_vec();
    let mut at = 8;
    for (index, sheet) in pages.iter().enumerate() {
        // The pixels, then values too long for the directory, then it.
        let strip = at;
        let mut after = sheet.bytes.clone();
        after.resize(after.len().next_multiple_of(2), 0);
        let mut tags = sheet.tags.clone();
        tags.push((STRIP_AT, Value::Long(position(strip)?)));
        tags.push((STRIP_LENGTH, Value::Long(position(sheet.bytes.len())?)));
        tags.push((
            PAGE,
            Value::Short(vec![numbered(index)?, numbered(pages.len())?]),
        ));
        tags.sort_by_key(|(tag, _)| *tag);
        let mut directory = numbered(tags.len())?.to_be_bytes().to_vec();
        for (tag, value) in &tags {
            let (kind, count, mut bytes) = value.written()?;
            directory.extend(tag.to_be_bytes());
            directory.extend(kind.to_be_bytes());
            directory.extend(count.to_be_bytes());
            if bytes.len() <= 4 {
                bytes.resize(4, 0);
                directory.extend(bytes);
            } else {
                directory.extend(position(at + after.len())?.to_be_bytes());
                after.extend(bytes);
                after.resize(after.len().next_multiple_of(2), 0);
            }
        }
        // Where this directory is, which the one before ends with.
        before.extend(position(at + after.len())?.to_be_bytes());
        output.write_all(&before)?;
        output.write_all(&after)?;
        at += after.len() + directory.len() + 4;
        before = directory;
    }
    before.extend([0; 4]);
    output.write_all(&before)?;
    output.flush()
}

impl Value {
    /// Its type, count and bytes.
    fn written(&self) -> std::io::Result<(u16, u32, Vec<u8>)> {
        Ok(match self {
            Self::Short(values) => (
                3,
                position(values.len())?,
                values
                    .iter()
                    .flat_map(|value| value.to_be_bytes())
                    .collect(),
            ),
            Self::Long(value) => (4, 1, value.to_be_bytes().to_vec()),
            Self::Ratio(over, under) => (5, 1, [over.to_be_bytes(), under.to_be_bytes()].concat()),
            Self::Bytes(bytes) => (7, position(bytes.len())?, bytes.clone()),
        })
    }
}

fn position(at: usize) -> std::io::Result<u32> {
    u32::try_from(at).map_err(|_| too_large("a TIFF holds at most 4 GB"))
}

fn numbered(value: usize) -> std::io::Result<u16> {
    u16::try_from(value).map_err(|_| too_large("a TIFF holds at most 65535 pages"))
}

fn too_large(why: &str) -> Error {
    Error::new(ErrorKind::FileTooLarge, why)
}

const WIDTH: u16 = 256;
const HEIGHT: u16 = 257;
const BITS: u16 = 258;
const COMPRESSION: u16 = 259;
const COLORS: u16 = 262;
const STRIP_AT: u16 = 273;
const SAMPLES: u16 = 277;
const STRIP_ROWS: u16 = 278;
const STRIP_LENGTH: u16 = 279;
const ACROSS_DPI: u16 = 282;
const DOWN_DPI: u16 = 283;
const PAGE: u16 = 297;
const PREDICTOR: u16 = 317;
const PROFILE: u16 = 34_675;

#[cfg(test)]
mod tests {
    use super::*;
    use crate::saving::tests::how;
    use crate::wire::Format;

    #[test]
    fn each_page_has_a_directory_and_leads_to_the_next() {
        let gray = Picture::drawn_gray(5, 4, |x, y| (x * 40 + y) as u8);
        let black = Picture::drawn_gray(9, 2, |x, _| if x == 3 { 0 } else { 255 });
        let how = How {
            compression: Compression::None,
            ..how(Format::Tiff)
        };
        let pages = [&gray, &black].map(|page| Rc::new(sheet(page, 300.0, &how)));
        let mut tiff = Vec::new();
        write(&mut tiff, &pages).expect("a Vec takes it");

        let short = |at: usize| usize::from(u16::from_be_bytes([tiff[at], tiff[at + 1]]));
        let long = |at: usize| (short(at) << 16) | short(at + 2);
        let directory = |at: usize| -> Vec<(usize, usize)> {
            (0..short(at))
                .map(|entry| at + 2 + entry * 12)
                .map(|entry| match short(entry + 2) {
                    3 => (short(entry), short(entry + 8)),
                    _ => (short(entry), long(entry + 8)),
                })
                .collect()
        };
        let value = |of: &[(usize, usize)], tag: u16| {
            of.iter()
                .find(|(is, _)| *is == usize::from(tag))
                .map(|(_, value)| *value)
        };
        assert_eq!(&tiff[..4], b"MM\0*");
        let first = directory(long(4));
        assert_eq!(value(&first, WIDTH), Some(5));
        let strip = value(&first, STRIP_AT).expect("it has pixels");
        assert_eq!(tiff[strip..strip + 20], gray.bytes());
        assert_eq!(
            long(value(&first, ACROSS_DPI).expect("it has a size")),
            30_000
        );

        let second = directory(long(long(4) + 2 + first.len() * 12));
        assert_eq!(value(&second, WIDTH), Some(9));
        assert_eq!(value(&second, STRIP_LENGTH), Some(4));
        let strip = value(&second, STRIP_AT).expect("it has pixels");
        assert_eq!(tiff[strip..strip + 4], [0xef, 0xff, 0xef, 0xff]);
        assert_eq!(
            long(long(long(4) + 2 + first.len() * 12) + 2 + second.len() * 12),
            0
        );
    }
}
