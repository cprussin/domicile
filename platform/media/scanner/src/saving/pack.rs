//! Packs samples so that nothing is lost.

use std::io::Write as _;

use flate2::write::ZlibEncoder;
use weezl::encode::Encoder;
use weezl::BitOrder;

use crate::picture::Picture;
use crate::wire::Compression;

/// Zlib's, as PDF, TIFF and PostScript hold it.
pub fn zipped(bytes: &[u8]) -> Vec<u8> {
    let mut encoder = ZlibEncoder::new(Vec::new(), flate2::Compression::new(7));
    encoder.write_all(bytes).expect("a Vec takes it");
    encoder.finish().expect("a Vec takes it")
}

/// LZW as TIFF, PDF and PostScript do it.
pub fn lzw(bytes: &[u8]) -> Vec<u8> {
    Encoder::with_tiff_size_switch(BitOrder::Msb, 8)
        .encode(bytes)
        .expect("every byte has a code")
}

/// How a picture of many shades is packed: only these three can.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Shades {
    Plain,
    Zip,
    Lzw,
}

impl Shades {
    pub fn of(compression: Compression) -> Self {
        match compression {
            Compression::None => Self::Plain,
            Compression::Lzw => Self::Lzw,
            Compression::Automatic | Compression::Zip | Compression::Jbig2 | Compression::Fax => {
                Self::Zip
            }
        }
    }

    pub fn packed(self, bytes: Vec<u8>) -> Vec<u8> {
        match self {
            Self::Plain => bytes,
            Self::Zip => zipped(&bytes),
            Self::Lzw => lzw(&bytes),
        }
    }
}

/// A picture's samples, high byte first if `deep`.
pub fn samples(picture: &Picture, deep: bool) -> Vec<u8> {
    if deep {
        picture
            .samples()
            .iter()
            .flat_map(|sample| sample.to_be_bytes())
            .collect()
    } else {
        picture.bytes()
    }
}

/// Each sample less the one to its left, which packs far smaller: TIFF's
/// predictor 2, which PDF and PostScript take too.
pub fn differences(picture: &Picture, deep: bool) -> Vec<u8> {
    let channels = if picture.is_gray() { 1 } else { 3 };
    let row = picture.width() as usize * channels;
    let bytes = samples(picture, deep);
    if deep {
        let samples = picture.samples();
        (0..samples.len())
            .flat_map(|at| {
                let left = if at % row < channels {
                    0
                } else {
                    samples[at - channels]
                };
                samples[at].wrapping_sub(left).to_be_bytes()
            })
            .collect()
    } else {
        (0..bytes.len())
            .map(|at| {
                let left = if at % row < channels {
                    0
                } else {
                    bytes[at - channels]
                };
                bytes[at].wrapping_sub(left)
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::read::ZlibDecoder;
    use std::io::Read as _;

    #[test]
    fn what_is_packed_unpacks() {
        let bytes: Vec<u8> = (0..20_000_u32).map(|at| (at * at % 251) as u8).collect();
        let mut unzipped = Vec::new();
        ZlibDecoder::new(zipped(&bytes).as_slice())
            .read_to_end(&mut unzipped)
            .expect("zlib's");
        assert_eq!(unzipped, bytes);
        let unpacked = weezl::decode::Decoder::with_tiff_size_switch(BitOrder::Msb, 8)
            .decode(&lzw(&bytes))
            .expect("LZW");
        assert_eq!(unpacked, bytes);
    }
}
