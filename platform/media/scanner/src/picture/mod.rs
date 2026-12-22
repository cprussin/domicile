//! Pictures in memory, and what [`develop`] does to a scanned page.

mod edges;
mod filters;
mod geometry;
mod ink;
mod tone;

use std::io::{BufRead, Seek, Write};

use thiserror::Error;

use crate::wire::{Area, Colors, Histogram, Recipe};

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

#[derive(Debug, Error)]
pub enum BadPicture {
    #[error("the picture could not be read: {0}")]
    Read(#[from] png::DecodingError),
    #[error("the picture is too large for this computer")]
    Large,
    #[error("the picture has {0:?} pixels; gray and RGB are read")]
    Colors(png::ColorType),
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
pub fn develop(page: &Picture, recipe: &Recipe, longest: Option<u32>) -> Developed {
    let cut = geometry::cut(page, &recipe.area);
    let (small, scale) = geometry::shrunk(cut, longest);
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
    Developed {
        picture,
        histogram: tone::fixed(&histogram, recipe.fix),
        blank,
    }
}

impl Picture {
    pub fn read_png(input: impl BufRead + Seek) -> Result<Self, BadPicture> {
        let mut decoder = png::Decoder::new(input);
        // 1-bit samples come as whole bytes.
        decoder.set_transformations(png::Transformations::EXPAND);
        let mut reader = decoder.read_info()?;
        let mut bytes = vec![0; reader.output_buffer_size().ok_or(BadPicture::Large)?];
        let info = reader.next_frame(&mut bytes)?;
        let channels = match info.color_type {
            png::ColorType::Grayscale => Ok(1),
            png::ColorType::Rgb => Ok(3),
            other => Err(BadPicture::Colors(other)),
        }?;
        let samples = match info.bit_depth {
            png::BitDepth::Sixteen => bytes
                .as_chunks::<2>()
                .0
                .iter()
                .map(|sample| u16::from_be_bytes(*sample))
                .collect(),
            _ => bytes.iter().map(|sample| widened(*sample)).collect(),
        };
        Ok(Self {
            width: info.width as usize,
            height: info.height as usize,
            channels,
            samples,
        })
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

    fn row(&self) -> usize {
        self.width * self.channels
    }

    fn pixel(&self, x: usize, y: usize) -> &[u16] {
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
        picture.samples.iter().map(|v| narrowed(*v)).collect()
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
    fn a_plain_recipe_changes_nothing() {
        let page = color(&[[[10, 20, 30], [200, 100, 50]]]);
        let made = develop(&page, &Recipe::default(), None);
        assert_eq!(made.picture, page);
        assert_eq!(made.histogram.red[10], 1);
        assert_eq!(made.histogram.blue[50], 1);
        assert!(!made.blank);
    }
}
