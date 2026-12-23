//! What a scanner sends, as one image.
//!
//! SANE gives a page as one frame of gray or RGB samples, or as three, one a
//! color. Each row may end in padding. A 1-bit gray sample is 1 for black,
//! the reverse of PNG's, and a 16-bit one is in native byte order.

use std::io::Write;

use thiserror::Error;

/// The samples a frame holds.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Samples {
    Gray,
    Rgb,
    Red,
    Green,
    Blue,
}

/// One frame, as `sane_get_parameters` and `sane_read` gave it.
pub struct Frame {
    pub samples: Samples,
    pub width: usize,
    /// Bits a sample: 1, 8 or 16.
    pub depth: usize,
    pub bytes_per_row: usize,
    /// Its rows, one after another. A partial last row is left out.
    pub bytes: Vec<u8>,
}

/// A page as PNG holds it: rows with no padding, big-endian samples.
#[derive(Debug)]
pub struct Raster {
    pub width: u32,
    pub height: u32,
    color: png::ColorType,
    depth: png::BitDepth,
    bytes: Vec<u8>,
}

#[derive(Debug, Error)]
pub enum BadPage {
    #[error("the scanner sent no rows")]
    Empty,
    #[error("the scanner sent {0} bits a sample; 1, 8 and 16 are read")]
    Depth(usize),
    #[error("the scanner sent frames that do not make one page: {0:?}")]
    Frames(Vec<Samples>),
    #[error("the scanner sent rows of {bytes} bytes, too few for {width} samples")]
    Row { bytes: usize, width: usize },
}

impl Raster {
    /// The page `frames` hold.
    pub fn new(frames: Vec<Frame>) -> Result<Self, BadPage> {
        let kinds: Vec<Samples> = frames.iter().map(|frame| frame.samples).collect();
        let first = frames.first().ok_or(BadPage::Empty)?;
        let (width, depth) = (first.width, first.depth);
        let channels = match first.samples {
            Samples::Gray => 1,
            Samples::Rgb | Samples::Red | Samples::Green | Samples::Blue => 3,
        };
        let packed = match kinds.as_slice() {
            [Samples::Gray] | [Samples::Rgb] => rows(first, channels)?,
            _ => {
                let plane = |samples| {
                    frames
                        .iter()
                        .find(|frame| {
                            frame.samples == samples && frame.width == width && frame.depth == depth
                        })
                        .filter(|_| frames.len() == 3)
                        .ok_or_else(|| BadPage::Frames(kinds.clone()))
                        .and_then(|frame| rows(frame, 1))
                };
                interleaved(
                    [
                        &plane(Samples::Red)?,
                        &plane(Samples::Green)?,
                        &plane(Samples::Blue)?,
                    ],
                    depth,
                )
            }
        };
        let row = row_bytes(width, depth, channels)?;
        let height = packed.len().checked_div(row).unwrap_or(0);
        if height == 0 {
            Err(BadPage::Empty)
        } else {
            let (bytes, depth) = match (depth, channels) {
                (1, 1) => (
                    packed.iter().map(|byte| !byte).collect(),
                    png::BitDepth::One,
                ),
                // PNG has no 1-bit RGB.
                (1, _) => (widened(&packed, row, width), png::BitDepth::Eight),
                (8, _) => (packed, png::BitDepth::Eight),
                _ => (big_endian(packed), png::BitDepth::Sixteen),
            };
            Ok(Self {
                width: u32::try_from(width).expect("a C int's worth"),
                height: u32::try_from(height).map_err(|_| BadPage::Empty)?,
                color: if channels == 1 {
                    png::ColorType::Grayscale
                } else {
                    png::ColorType::Rgb
                },
                depth,
                bytes,
            })
        }
    }

    /// Writes the page to `output` as a PNG, compressed for speed.
    pub fn write_png(&self, output: impl Write) -> Result<(), png::EncodingError> {
        let mut encoder = png::Encoder::new(output, self.width, self.height);
        encoder.set_color(self.color);
        encoder.set_depth(self.depth);
        encoder.set_compression(png::Compression::Fast);
        let mut writer = encoder.write_header()?;
        writer.write_image_data(&self.bytes)?;
        writer.finish()
    }
}

/// `frame`'s whole rows without their padding.
fn rows(frame: &Frame, channels: usize) -> Result<Vec<u8>, BadPage> {
    let row = row_bytes(frame.width, frame.depth, channels)?;
    if frame.bytes_per_row < row || row == 0 {
        Err(BadPage::Row {
            bytes: frame.bytes_per_row,
            width: frame.width,
        })
    } else {
        Ok(frame
            .bytes
            .chunks_exact(frame.bytes_per_row)
            .flat_map(|whole| &whole[..row])
            .copied()
            .collect())
    }
}

/// The bytes a row of `width` pixels takes with no padding.
fn row_bytes(width: usize, depth: usize, channels: usize) -> Result<usize, BadPage> {
    match depth {
        1 => Ok(width.div_ceil(8) * channels),
        8 | 16 => Ok(width * (depth / 8) * channels),
        other => Err(BadPage::Depth(other)),
    }
}

/// Three planes as RGB. A 1-bit RGB row is a byte of 8 red samples, one of
/// green and one of blue, so planes of it go together by the byte too.
fn interleaved(planes: [&[u8]; 3], depth: usize) -> Vec<u8> {
    let sample = depth.div_ceil(8);
    let [red, green, blue] = planes.map(|plane| plane.chunks_exact(sample));
    red.zip(green)
        .zip(blue)
        .flat_map(|((red, green), blue)| [red, green, blue])
        .flatten()
        .copied()
        .collect()
}

/// 1-bit RGB rows as 8-bit ones, where 1 is a color's full strength.
fn widened(bytes: &[u8], row: usize, width: usize) -> Vec<u8> {
    bytes
        .chunks_exact(row)
        .flat_map(|row| {
            (0..width).flat_map(move |x| {
                (0..3).map(move |channel| {
                    let byte = row[x / 8 * 3 + channel];
                    if byte >> (7 - x % 8) & 1 == 1 {
                        u8::MAX
                    } else {
                        0
                    }
                })
            })
        })
        .collect()
}

fn big_endian(mut bytes: Vec<u8>) -> Vec<u8> {
    for sample in bytes.as_chunks_mut::<2>().0 {
        let native = u16::from_ne_bytes(*sample);
        *sample = native.to_be_bytes();
    }
    bytes
}

#[cfg(test)]
mod tests {
    use super::*;

    fn frame(samples: Samples, width: usize, depth: usize, row: usize, bytes: &[u8]) -> Frame {
        Frame {
            samples,
            width,
            depth,
            bytes_per_row: row,
            bytes: bytes.to_vec(),
        }
    }

    #[test]
    fn padding_and_a_partial_last_row_are_left_out() {
        let page = Raster::new(vec![frame(Samples::Gray, 2, 8, 3, &[1, 2, 0, 3, 4, 0, 5])])
            .expect("a page");
        assert_eq!((page.width, page.height), (2, 2));
        assert_eq!(page.bytes, [1, 2, 3, 4]);
    }

    #[test]
    fn black_and_white_is_inverted_as_png_has_it() {
        let page =
            Raster::new(vec![frame(Samples::Gray, 10, 1, 2, &[0b1010_0000, 0])]).expect("a page");
        assert_eq!((page.width, page.height), (10, 1));
        assert_eq!(page.bytes, [0b0101_1111, 0xff]);
    }

    #[test]
    fn deep_samples_turn_big_endian() {
        let native = 0x1234_u16.to_ne_bytes();
        let page = Raster::new(vec![frame(Samples::Gray, 1, 16, 2, &native)]).expect("a page");
        assert_eq!(page.bytes, [0x12, 0x34]);
    }

    #[test]
    fn three_frames_in_any_order_make_one_color_page() {
        let page = Raster::new(vec![
            frame(Samples::Blue, 2, 8, 2, &[5, 6]),
            frame(Samples::Red, 2, 8, 2, &[1, 2]),
            frame(Samples::Green, 2, 8, 2, &[3, 4]),
        ])
        .expect("a page");
        assert_eq!((page.width, page.height), (2, 1));
        assert_eq!(page.bytes, [1, 3, 5, 2, 4, 6]);
    }

    #[test]
    fn one_bit_color_widens_to_eight() {
        let page = Raster::new(vec![frame(
            Samples::Rgb,
            2,
            1,
            3,
            &[0b1000_0000, 0b0100_0000, 0b1100_0000],
        )])
        .expect("a page");
        assert_eq!(page.bytes, [255, 0, 255, 0, 255, 255]);
    }

    #[test]
    fn a_page_that_cannot_be_read_says_why() {
        let why = |frames| Raster::new(frames).expect_err("no page").to_string();
        assert_eq!(
            why(vec![frame(Samples::Gray, 2, 8, 2, &[])]),
            "the scanner sent no rows"
        );
        assert_eq!(
            why(vec![frame(Samples::Gray, 2, 12, 4, &[0; 4])]),
            "the scanner sent 12 bits a sample; 1, 8 and 16 are read"
        );
        assert_eq!(
            why(vec![frame(Samples::Red, 2, 8, 2, &[1, 2])]),
            "the scanner sent frames that do not make one page: [Red]"
        );
        assert_eq!(
            why(vec![frame(Samples::Rgb, 2, 8, 2, &[1, 2])]),
            "the scanner sent rows of 2 bytes, too few for 2 samples"
        );
    }
}
