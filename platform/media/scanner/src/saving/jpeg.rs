//! JPEG, for photos and for what lies behind a page's text.

use jpeg_encoder::{ColorType, Encoder, EncodingError, PixelDensity, SamplingFactor};
use thiserror::Error;

/// A picture to pack: rows of 8-bit gray or RGB.
pub struct Pixels<'a> {
    pub width: usize,
    pub height: usize,
    pub gray: bool,
    pub bytes: &'a [u8],
}

/// How to pack it.
pub struct Packing<'a> {
    /// From 1 to 100.
    pub quality: u8,
    /// Keeps color at half detail, which the eye hardly sees.
    pub soft_color: bool,
    pub dpi: f64,
    /// An ICC profile.
    pub profile: Option<&'a [u8]>,
}

#[derive(Debug, Error)]
pub enum BadJpeg {
    #[error("a JPEG is at most 65535 pixels a side")]
    Large,
    #[error("the JPEG could not be made: {0}")]
    Encode(#[from] EncodingError),
}

pub fn packed(pixels: &Pixels<'_>, packing: &Packing<'_>) -> Result<Vec<u8>, BadJpeg> {
    let side = |length: usize| u16::try_from(length).map_err(|_| BadJpeg::Large);
    let (width, height) = (side(pixels.width)?, side(pixels.height)?);
    let mut bytes = Vec::new();
    let mut encoder = Encoder::new(&mut bytes, packing.quality.clamp(1, 100));
    encoder.set_progressive(true);
    encoder.set_optimized_huffman_tables(true);
    encoder.set_sampling_factor(if packing.soft_color {
        SamplingFactor::F_2_2
    } else {
        SamplingFactor::F_1_1
    });
    encoder.set_density(PixelDensity::dpi(packing.dpi.round() as u16));
    if let Some(profile) = packing.profile {
        encoder.add_icc_profile(profile)?;
    }
    let color = if pixels.gray {
        ColorType::Luma
    } else {
        ColorType::Rgb
    };
    encoder.encode(pixels.bytes, width, height, color)?;
    Ok(bytes)
}
