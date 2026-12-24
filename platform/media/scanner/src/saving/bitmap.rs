//! Pictures of only black and white, and how files pack them.

use std::convert::Infallible;

use fax::encoder::Encoder;
use fax::{Color, VecWriter};

use super::jbig2;

/// Black and white pixels, eight to a byte, each row starting a new byte.
#[derive(Clone, Debug, PartialEq)]
pub struct Bitmap {
    pub width: usize,
    pub height: usize,
    /// Set bits are black.
    bytes: Vec<u8>,
}

impl Bitmap {
    /// The picture that is black where `black` says, given a column and row.
    pub fn new(width: usize, height: usize, black: impl Fn(usize, usize) -> bool) -> Self {
        let row = width.div_ceil(8);
        let mut bytes = vec![0; row * height];
        for y in 0..height {
            for x in (0..width).filter(|x| black(*x, y)) {
                bytes[y * row + x / 8] |= 0x80 >> (x % 8);
            }
        }
        Self {
            width,
            height,
            bytes,
        }
    }

    pub fn is_black(&self, x: usize, y: usize) -> bool {
        self.bytes[y * self.width.div_ceil(8) + x / 8] & (0x80 >> (x % 8)) != 0
    }

    /// It with white added at its right and bottom to be this large.
    pub fn padded(&self, width: usize, height: usize) -> Self {
        Self::new(width, height, |x, y| {
            x < self.width && y < self.height && self.is_black(x, y)
        })
    }

    /// Its bytes, set bits black.
    pub fn bytes(&self) -> &[u8] {
        &self.bytes
    }

    /// Its bytes, set bits white, as most files have them.
    pub fn white_set(&self) -> Vec<u8> {
        self.bytes.iter().map(|byte| !byte).collect()
    }

    /// Fax's group 4, set bits black.
    pub fn as_fax(&self) -> Vec<u8> {
        let mut encoder = Encoder::new(VecWriter::new());
        for y in 0..self.height {
            let row = (0..self.width).map(|x| match self.is_black(x, y) {
                true => Color::Black,
                false => Color::White,
            });
            ok(encoder.encode_line(
                row,
                u32::try_from(self.width).expect("a page is that narrow"),
            ));
        }
        let mut writer = ok(encoder.finish());
        writer.pad();
        writer.finish()
    }

    /// JBIG2 as PDF holds it: segments, with no file header. Set bits black.
    pub fn as_jbig2(&self) -> Vec<u8> {
        jbig2::encoded(self)
    }
}

/// What writing to memory gives, as it can't fail.
fn ok<T>(written: Result<T, Infallible>) -> T {
    match written {
        Ok(value) => value,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use fax::decoder::{decode_g4, pels};

    #[test]
    fn set_bits_are_black() {
        let bitmap = Bitmap::new(9, 2, |x, y| x == 8 || (x == 0 && y == 1));
        assert_eq!(bitmap.bytes(), [0, 0x80, 0x80, 0x80]);
        assert_eq!(bitmap.white_set(), [0xff, 0x7f, 0x7f, 0x7f]);
        assert!(bitmap.is_black(8, 0) && !bitmap.is_black(7, 0));
    }

    #[test]
    fn padding_is_white() {
        let padded = Bitmap::new(7, 1, |_, _| true).padded(9, 2);
        assert_eq!(padded.bytes(), [0xfe, 0, 0, 0]);
    }

    #[test]
    fn a_fax_reads_back() {
        let bitmap = Bitmap::new(37, 20, |x, y| (x * y) % 5 == 1 || x == y);
        let mut read = Vec::new();
        decode_g4(bitmap.as_fax().into_iter(), 37, Some(20), |line| {
            read.push(
                pels(line, 37)
                    .map(|c| c == Color::Black)
                    .collect::<Vec<_>>(),
            );
        });
        let expected: Vec<Vec<bool>> = (0..20)
            .map(|y| (0..37).map(|x| bitmap.is_black(x, y)).collect())
            .collect();
        assert_eq!(read, expected);
    }
}
