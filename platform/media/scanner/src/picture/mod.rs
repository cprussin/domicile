//! Pictures in memory, and what [`develop`] does to a scanned page.

mod edges;
mod filters;
mod geometry;
mod ink;
mod profile;
mod tone;

use std::io::{BufRead, Seek, Write};

use thiserror::Error;

use crate::wire::{Area, Colors, Histogram, Recipe, Turns};

pub use edges::things;

/// A picture: rows of gray or RGB samples, each from 0 to 65535.
#[derive(Clone, Debug, PartialEq)]
pub struct Picture {
    width: usize,
    height: usize,
    /// 1 for gray, 3 for RGB.
    channels: usize,
    samples: Vec<u16>,
}

/// The most pixels a picture has: more than the largest paper, A0, at 600
/// dots an inch.
const MOST_PIXELS: usize = 600_000_000;

#[derive(Debug, Error)]
pub enum BadPicture {
    #[error("the picture could not be read: {0}")]
    Read(#[from] png::DecodingError),
    #[error("the picture is too large for this computer")]
    Large,
    #[error("the color profile could not be opened: {0}")]
    NoProfile(std::io::Error),
    #[error("the color profile is not one for a scanner: {0}")]
    Profile(moxcms::CmsError),
    #[error("the picture has no pixels")]
    Empty,
}

/// A page made as its recipe says.
pub struct Developed {
    pub picture: Picture,
    /// The page's colors once fixed, which its levels change.
    pub histogram: Histogram,
    /// Whether nothing is on it.
    pub blank: bool,
}

/// Makes `page` as `recipe` says, no longer than `longest` pixels a side.
///
/// It is shrunk before the slow steps, so a small preview is quick. Filters
/// are sized in inches, so it looks as the whole page will.
pub fn develop(
    page: &Picture,
    recipe: &Recipe,
    longest: Option<u32>,
) -> Result<Developed, BadPicture> {
    let cut = geometry::cut(page, &recipe.area);
    let (small, scale) = geometry::shrunk(cut, longest);
    let small = match &recipe.profile {
        Some(path) => profile::matched(small, path, recipe.intent, recipe.match_black)?,
        None => small,
    };
    let dpi = recipe.dpi * scale;
    let turned = geometry::turned(small, recipe.turns, recipe.mirror);
    let clean = filters::cleaned(turned, recipe, dpi);
    let histogram = tone::histogram(&clean, recipe.negative);
    let toned = tone::toned(clean, recipe, &histogram);
    let sharp = filters::sharpened(toned, recipe.sharpen, dpi);
    let blank = ink::is_blank(&sharp);
    let picture = match recipe.colors {
        Colors::Color => sharp,
        Colors::Gray => ink::gray(sharp, recipe.leave_out),
        Colors::BlackAndWhite => ink::black_and_white(
            ink::gray(sharp, recipe.leave_out),
            recipe.black_below,
            recipe.dither,
        ),
    };
    Ok(Developed {
        picture,
        histogram: tone::fixed(&histogram, recipe.fix),
        blank,
    })
}

/// Whether a picture may be so large. A small file can claim any size.
pub fn fits(width: usize, height: usize) -> Result<(), BadPicture> {
    match width.checked_mul(height) {
        Some(1..=MOST_PIXELS) => Ok(()),
        Some(0) => Err(BadPicture::Empty),
        _ => Err(BadPicture::Large),
    }
}

impl Picture {
    /// Reads a page this service made: gray or RGB.
    pub fn read_png(input: impl BufRead + Seek) -> Result<Self, BadPicture> {
        Ok(Self::read_any_png(input)?.0)
    }

    /// Reads any PNG, see-through parts as on white paper. With it are its
    /// dots a meter, if it has them.
    pub fn read_any_png(input: impl BufRead + Seek) -> Result<(Self, Option<u32>), BadPicture> {
        let mut decoder = png::Decoder::new(input);
        // 1-bit samples come as whole bytes, and a palette's as its colors.
        decoder.set_transformations(png::Transformations::EXPAND);
        let mut reader = decoder.read_info()?;
        fits(reader.info().width as usize, reader.info().height as usize)?;
        let mut bytes = vec![0; reader.output_buffer_size().ok_or(BadPicture::Large)?];
        let info = reader.next_frame(&mut bytes)?;
        let channels = info.color_type.samples();
        let samples = match info.bit_depth {
            png::BitDepth::Sixteen => bytes
                .as_chunks::<2>()
                .0
                .iter()
                .map(|sample| u16::from_be_bytes(*sample))
                .collect(),
            _ => bytes.iter().map(|sample| widened(*sample)).collect(),
        };
        let dots = reader.info().pixel_dims.and_then(|dots| match dots.unit {
            png::Unit::Meter => Some(dots.xppu),
            png::Unit::Unspecified => None,
        });
        let picture =
            Self::of_samples(info.width as usize, info.height as usize, channels, samples);
        Ok((picture, dots))
    }

    /// A picture of gray or RGB samples. A sample of how solid each pixel is
    /// may follow its colors, and what is see-through shows white paper.
    pub fn of_samples(width: usize, height: usize, channels: usize, samples: Vec<u16>) -> Self {
        assert_eq!(samples.len(), width * height * channels);
        let (channels, samples) = match channels {
            2 | 4 => (
                channels - 1,
                samples
                    .chunks_exact(channels)
                    .flat_map(|pixel| {
                        let solid = u32::from(pixel[channels - 1]);
                        let white = u32::from(u16::MAX);
                        pixel[..channels - 1].iter().map(move |sample| {
                            let over = u32::from(*sample) * solid / white + white - solid;
                            u16::try_from(over).expect("at most white")
                        })
                    })
                    .collect(),
            ),
            _ => (channels, samples),
        };
        Self {
            width,
            height,
            channels,
            samples,
        }
    }

    /// As [`Picture::of_samples`], from 8-bit ones.
    pub fn of_bytes(width: usize, height: usize, channels: usize, samples: &[u8]) -> Self {
        let samples = samples.iter().map(|sample| widened(*sample)).collect();
        Self::of_samples(width, height, channels, samples)
    }

    /// Blank white paper.
    pub fn blank(width: usize, height: usize) -> Result<Self, BadPicture> {
        fits(width, height)?;
        let samples = vec![u16::MAX; width * height];
        Ok(Self::of_samples(width, height, 1, samples))
    }

    /// Writes the picture as a PNG, compressed for speed. `deep` keeps 16
    /// bits a sample.
    pub fn write_png(&self, output: impl Write, deep: bool) -> Result<(), png::EncodingError> {
        let mut encoder = png::Encoder::new(output, self.width(), self.height());
        encoder.set_color(if self.channels == 1 {
            png::ColorType::Grayscale
        } else {
            png::ColorType::Rgb
        });
        encoder.set_compression(png::Compression::Fast);
        let bytes: Vec<u8> = if deep {
            encoder.set_depth(png::BitDepth::Sixteen);
            self.samples
                .iter()
                .flat_map(|sample| sample.to_be_bytes())
                .collect()
        } else {
            encoder.set_depth(png::BitDepth::Eight);
            self.samples
                .iter()
                .map(|sample| narrowed(*sample))
                .collect()
        };
        let mut writer = encoder.write_header()?;
        writer.write_image_data(&bytes)?;
        writer.finish()
    }

    pub fn width(&self) -> u32 {
        u32::try_from(self.width).expect("a PNG's width")
    }

    pub fn height(&self) -> u32 {
        u32::try_from(self.height).expect("a PNG's height")
    }

    /// A copy with its longer side at most `longest` pixels.
    pub fn shrunk(&self, longest: u32) -> Self {
        geometry::shrunk(self.clone(), Some(longest)).0
    }

    /// Whether it is gray, and has one sample a pixel.
    pub fn is_gray(&self) -> bool {
        self.channels == 1
    }

    /// Its samples in 8 bits.
    pub fn bytes(&self) -> Vec<u8> {
        self.samples.iter().map(|v| narrowed(*v)).collect()
    }

    /// Its samples, from 0 to 65535.
    pub fn samples(&self) -> &[u16] {
        &self.samples
    }

    /// Whether 8 bits a sample would lose any of it.
    pub fn is_deep(&self) -> bool {
        self.samples.iter().any(|v| v % 257 != 0)
    }

    /// Whether it has only black and white.
    pub fn is_black_and_white(&self) -> bool {
        self.is_gray() && self.samples.iter().all(|v| matches!(*v, 0 | u16::MAX))
    }

    /// How bright each pixel is, in 8 bits.
    pub fn brightnesses(&self) -> Vec<u8> {
        self.samples
            .chunks(self.channels)
            .map(|pixel| narrowed(sample(brightness(pixel))))
            .collect()
    }

    /// The picture after quarter turns.
    pub fn turned(self, turns: Turns) -> Self {
        geometry::turned(self, turns, false)
    }

    /// The picture with each RGB pixel changed. A gray one stays as it is.
    pub fn recolored(self, change: impl Fn([u16; 3]) -> [u16; 3] + Sync) -> Self {
        if self.is_gray() {
            self
        } else {
            self.by_rows(|y, row| {
                let from = &self.samples[y * self.row()..];
                for (made, pixel) in row
                    .as_chunks_mut::<3>()
                    .0
                    .iter_mut()
                    .zip(from.as_chunks::<3>().0)
                {
                    *made = change(*pixel);
                }
            })
        }
    }

    /// A color picture for a test, each pixel's 8-bit color by its place.
    #[cfg(test)]
    pub fn drawn(width: usize, height: usize, color: impl Fn(usize, usize) -> [u8; 3]) -> Self {
        Self {
            width,
            height,
            channels: 3,
            samples: (0..width * height)
                .flat_map(|at| color(at % width, at / width).map(widened))
                .collect(),
        }
    }

    /// As [`Picture::drawn`], in gray.
    #[cfg(test)]
    pub fn drawn_gray(width: usize, height: usize, value: impl Fn(usize, usize) -> u8) -> Self {
        Self {
            width,
            height,
            channels: 1,
            samples: (0..width * height)
                .map(|at| widened(value(at % width, at / width)))
                .collect(),
        }
    }

    fn row(&self) -> usize {
        self.width * self.channels
    }

    /// The samples of one pixel.
    pub fn pixel(&self, x: usize, y: usize) -> &[u16] {
        let at = y * self.row() + x * self.channels;
        &self.samples[at..at + self.channels]
    }

    /// A picture of the same size and kind, its rows made by `row`, which is
    /// given each row's number and its samples to fill. Runs on every core.
    fn by_rows(&self, row: impl Fn(usize, &mut [u16]) + Sync) -> Self {
        Self::made(self.width, self.height, self.channels, row)
    }

    /// As [`Picture::by_rows`], of any size.
    fn made(
        width: usize,
        height: usize,
        channels: usize,
        row: impl Fn(usize, &mut [u16]) + Sync,
    ) -> Self {
        let mut samples = vec![0; width * height * channels];
        let length = (width * channels).max(1);
        let threads = std::thread::available_parallelism().map_or(1, usize::from);
        let rows = height.div_ceil(threads).max(1);
        std::thread::scope(|scope| {
            for (part, samples) in samples.chunks_mut(rows * length).enumerate() {
                let row = &row;
                scope.spawn(move || {
                    for (index, samples) in samples.chunks_mut(length).enumerate() {
                        row(part * rows + index, samples);
                    }
                });
            }
        });
        Self {
            width,
            height,
            channels,
            samples,
        }
    }
}

/// The whole page, unturned.
impl Default for Area {
    fn default() -> Self {
        Self {
            x: 0.0,
            y: 0.0,
            width: 1.0,
            height: 1.0,
            angle: 0.0,
        }
    }
}

fn widened(sample: u8) -> u16 {
    u16::from(sample) * 257
}

fn narrowed(sample: u16) -> u8 {
    u8::try_from((u32::from(sample) + 128) / 257).expect("65535 narrows to 255")
}

/// `value` from 0 to 1 as a sample.
fn sample(value: f32) -> u16 {
    // A cast saturates, so out of range values clip.
    (value * f32::from(u16::MAX)).round() as u16
}

/// How bright a pixel is, from 0 to 1, by how the eye weighs each color.
fn brightness(pixel: &[u16]) -> f32 {
    let value = match pixel {
        [red, green, blue] => {
            0.299 * f32::from(*red) + 0.587 * f32::from(*green) + 0.114 * f32::from(*blue)
        }
        _ => f32::from(pixel[0]),
    };
    value / f32::from(u16::MAX)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A gray picture of 8-bit rows.
    pub(super) fn gray<const WIDTH: usize>(rows: &[[u8; WIDTH]]) -> Picture {
        Picture {
            width: WIDTH,
            height: rows.len(),
            channels: 1,
            samples: rows.iter().flatten().map(|v| widened(*v)).collect(),
        }
    }

    /// A color picture of 8-bit rows.
    pub(super) fn color<const WIDTH: usize>(rows: &[[[u8; 3]; WIDTH]]) -> Picture {
        Picture {
            width: WIDTH,
            height: rows.len(),
            channels: 3,
            samples: rows
                .iter()
                .flatten()
                .flatten()
                .map(|v| widened(*v))
                .collect(),
        }
    }

    /// A picture's samples in 8 bits.
    pub(super) fn bytes(picture: &Picture) -> Vec<u8> {
        picture.bytes()
    }

    #[test]
    fn a_picture_reads_back_as_it_was_written() {
        let picture = Picture {
            width: 2,
            height: 1,
            channels: 3,
            samples: vec![1, 2, 3, 65_535, 40_000, 0],
        };
        let mut deep = Vec::new();
        picture.write_png(&mut deep, true).expect("a Vec takes it");
        let read = Picture::read_png(std::io::Cursor::new(deep)).expect("a PNG");
        assert_eq!(read, picture);

        let mut shallow = Vec::new();
        picture
            .write_png(&mut shallow, false)
            .expect("a Vec takes it");
        let read = Picture::read_png(std::io::Cursor::new(shallow)).expect("a PNG");
        assert_eq!(bytes(&read), [0, 0, 0, 255, 156, 0]);
    }

    #[test]
    fn no_picture_is_larger_than_any_paper() {
        assert!(matches!(
            Picture::blank(1, u32::MAX as usize),
            Err(BadPicture::Large)
        ));
        assert!(matches!(
            Picture::blank(usize::MAX, 2),
            Err(BadPicture::Large)
        ));
        assert!(matches!(Picture::blank(0, 9), Err(BadPicture::Empty)));
        assert!(Picture::blank(9, 9).is_ok());
    }

    #[test]
    fn a_plain_recipe_changes_nothing() {
        let page = color(&[[[10, 20, 30], [200, 100, 50]]]);
        let made = develop(&page, &Recipe::default(), None).expect("no profile to read");
        assert_eq!(made.picture, page);
        assert_eq!(made.histogram.red[10], 1);
        assert_eq!(made.histogram.blue[50], 1);
        assert!(!made.blank);
    }
}
