//! The formats that are one picture a file.

use std::borrow::Cow;

use thiserror::Error;

use super::bitmap::Bitmap;
use super::color::profile;
use super::jpeg::{self, BadJpeg, Packing, Pixels};
use super::pack::samples;
use super::How;
use crate::picture::Picture;
use crate::wire::Shrink;

#[derive(Debug, Error)]
pub enum BadImage {
    #[error(transparent)]
    Jpeg(#[from] BadJpeg),
    #[error("the PNG could not be made: {0}")]
    Png(#[from] png::EncodingError),
    #[error("the WebP could not be made: {0}")]
    Webp(#[from] image_webp::EncodingError),
}

pub fn jpeg(page: &Picture, dpi: f64, how: &How) -> Result<Vec<u8>, BadImage> {
    Ok(jpeg::packed(
        &Pixels {
            width: page.width() as usize,
            height: page.height() as usize,
            gray: page.is_gray(),
            bytes: &page.bytes(),
        },
        &Packing {
            quality: how.quality,
            soft_color: matches!(how.shrink, Shrink::Balanced | Shrink::Smallest),
            dpi,
            profile: how
                .embed_profile
                .then(|| profile(how.color_space, page.is_gray()))
                .as_deref(),
        },
    )?)
}

pub fn png(page: &Picture, dpi: f64, how: &How) -> Result<Vec<u8>, BadImage> {
    let (width, height) = (page.width(), page.height());
    let mut info = png::Info::with_size(width, height);
    let dots = (dpi / 0.0254).round() as u32;
    info.pixel_dims = Some(png::PixelDimensions {
        xppu: dots,
        yppu: dots,
        unit: png::Unit::Meter,
    });
    if how.embed_profile {
        info.icc_profile = Some(Cow::Owned(profile(how.color_space, page.is_gray())));
    }
    info.color_type = if page.is_gray() {
        png::ColorType::Grayscale
    } else {
        png::ColorType::Rgb
    };
    let bytes = if page.is_black_and_white() {
        info.bit_depth = png::BitDepth::One;
        let row = width as usize;
        let samples = page.samples();
        Bitmap::new(row, height as usize, |x, y| samples[y * row + x] == 0).white_set()
    } else {
        info.bit_depth = if how.deep {
            png::BitDepth::Sixteen
        } else {
            png::BitDepth::Eight
        };
        samples(page, how.deep)
    };
    let mut made = Vec::new();
    let mut encoder = png::Encoder::with_info(&mut made, info)?;
    encoder.set_compression(match how.shrink {
        Shrink::Smallest => png::Compression::High,
        Shrink::Balanced | Shrink::Lossless => png::Compression::Balanced,
        Shrink::Off => png::Compression::Fast,
    });
    let mut writer = encoder.write_header()?;
    writer.write_image_data(&bytes)?;
    writer.finish()?;
    Ok(made)
}

/// A WebP with nothing lost, which is still smaller than a PNG.
pub fn webp(page: &Picture, how: &How) -> Result<Vec<u8>, BadImage> {
    let mut made = Vec::new();
    let mut encoder = image_webp::WebPEncoder::new(&mut made);
    if how.embed_profile {
        encoder.set_icc_profile(profile(how.color_space, page.is_gray()));
    }
    let color = if page.is_gray() {
        image_webp::ColorType::L8
    } else {
        image_webp::ColorType::Rgb8
    };
    encoder.encode(&page.bytes(), page.width(), page.height(), color)?;
    Ok(made)
}

/// The plainest picture there is: a line that says its size, then its
/// samples.
pub fn pnm(page: &Picture, how: &How) -> Vec<u8> {
    let (width, height) = (page.width(), page.height());
    if page.is_black_and_white() {
        let row = width as usize;
        let samples = page.samples();
        let bitmap = Bitmap::new(row, height as usize, |x, y| samples[y * row + x] == 0);
        let mut made = format!("P4\n{width} {height}\n").into_bytes();
        made.extend(bitmap.bytes());
        made
    } else {
        let kind = if page.is_gray() { "P5" } else { "P6" };
        let most = if how.deep { 65_535 } else { 255 };
        let mut made = format!("{kind}\n{width} {height}\n{most}\n").into_bytes();
        made.extend(samples(page, how.deep));
        made
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::saving::tests::how;
    use crate::wire::Format;
    use std::io::Cursor;

    #[test]
    fn a_png_keeps_every_pixel_its_size_and_its_colors_meaning() {
        let page = Picture::drawn(4, 3, |x, y| [x as u8 * 60, y as u8 * 80, 9]);
        let how = How {
            deep: true,
            embed_profile: true,
            ..how(Format::Png)
        };
        let made = png(&page, 300.0, &how).expect("a PNG");
        assert_eq!(Picture::read_png(Cursor::new(&made)).expect("a PNG"), page);
        let reader = png::Decoder::new(Cursor::new(&made))
            .read_info()
            .expect("a PNG");
        let info = reader.info();
        assert_eq!(info.bit_depth, png::BitDepth::Sixteen);
        assert_eq!(info.pixel_dims.expect("it has a size").xppu, 11_811);
        assert!(info.icc_profile.is_some());
    }

    #[test]
    fn black_and_white_takes_a_bit_a_pixel() {
        let page = Picture::drawn_gray(9, 2, |x, _| if x == 8 { 0 } else { 255 });
        let made = png(&page, 300.0, &how(Format::Png)).expect("a PNG");
        assert_eq!(Picture::read_png(Cursor::new(&made)).expect("a PNG"), page);
        assert_eq!(pnm(&page, &how(Format::Pnm)), b"P4\n9 2\n\0\x80\0\x80");
    }

    #[test]
    fn a_webp_keeps_every_pixel() {
        let page = Picture::drawn(4, 3, |x, y| [x as u8 * 60, y as u8 * 80, 9]);
        let made = webp(&page, &how(Format::Webp)).expect("a WebP");
        let mut decoder = image_webp::WebPDecoder::new(Cursor::new(&made)).expect("a WebP");
        let mut read = vec![0; 4 * 3 * 3];
        decoder.read_image(&mut read).expect("a WebP");
        assert_eq!(read, page.bytes());
    }
}
