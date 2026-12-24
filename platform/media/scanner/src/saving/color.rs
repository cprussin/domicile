//! What a file's colors mean: turning a page's sRGB into another space, and
//! the ICC profile that tells programs of it.

use crate::icc::{parametric, text, written, xyz};
use crate::matrix::{inverted, multiplied, Matrix, SRGB, WHITE};
use crate::picture::Picture;
use crate::srgb;
use crate::wire::ColorSpace;

const ADOBE_RGB: Matrix = [
    [0.609_741_2, 0.205_276_5, 0.149_185_2],
    [0.311_111_5, 0.625_671_4, 0.063_217_2],
    [0.019_470_2, 0.060_867_3, 0.744_567_9],
];

const DISPLAY_P3: Matrix = [
    [0.515_121_5, 0.291_976_9, 0.157_104_5],
    [0.241_195_7, 0.692_245_5, 0.066_574_1],
    [-0.001_052_9, 0.041_885_4, 0.784_072_9],
];

impl ColorSpace {
    fn matrix(self) -> Matrix {
        match self {
            Self::Srgb => SRGB,
            Self::AdobeRgb => ADOBE_RGB,
            Self::DisplayP3 => DISPLAY_P3,
        }
    }

    /// A sample of this space for `light`, both from 0 to 1.
    fn curved(self, light: f64) -> f64 {
        match self {
            Self::Srgb | Self::DisplayP3 => srgb::curved(light),
            Self::AdobeRgb => light.powf(256.0 / 563.0),
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::Srgb => "sRGB",
            Self::AdobeRgb => "Adobe RGB (1998) compatible",
            Self::DisplayP3 => "Display P3 compatible",
        }
    }
}

/// `picture`, whose colors are sRGB, in `space`.
pub fn converted(picture: Picture, space: ColorSpace) -> Picture {
    if space == ColorSpace::Srgb {
        picture
    } else {
        let into = multiplied(&inverted(&space.matrix()), &SRGB);
        let light: Vec<f64> = (0..=u16::MAX).map(srgb::light).collect();
        let samples: Vec<u16> = (0..=u16::MAX)
            .map(|v| {
                let curved = space.curved(f64::from(v) / 65_535.0);
                // A cast saturates, so a color out of the space clips.
                (curved * 65_535.0).round() as u16
            })
            .collect();
        picture.recolored(|pixel| {
            let from = pixel.map(|v| light[usize::from(v)]);
            into.map(|row| {
                let sum: f64 = row.iter().zip(from).map(|(by, light)| by * light).sum();
                samples[usize::from((sum * 65_535.0).round() as u16)]
            })
        })
    }
}

/// An ICC profile (version 4) for a picture in `space`. A gray one's samples
/// are as in sRGB, whatever the space.
pub fn profile(space: ColorSpace, gray: bool) -> Vec<u8> {
    let curve = match if gray { ColorSpace::Srgb } else { space } {
        ColorSpace::Srgb | ColorSpace::DisplayP3 => {
            parametric(&[2.4, 1.0 / 1.055, 0.055 / 1.055, 1.0 / 12.92, 0.040_45])
        }
        ColorSpace::AdobeRgb => parametric(&[563.0 / 256.0]),
    };
    let name = if gray { "Gray" } else { space.name() };
    let mut tags: Vec<(&[u8; 4], Vec<u8>)> = vec![
        (b"desc", text(name)),
        (b"cprt", text("No copyright, use freely")),
        (b"wtpt", xyz(WHITE)),
    ];
    if gray {
        tags.push((b"kTRC", curve));
    } else {
        for (index, tag) in [b"rXYZ", b"gXYZ", b"bXYZ"].into_iter().enumerate() {
            tags.push((tag, xyz(space.matrix().map(|row| row[index]))));
        }
        for tag in [b"rTRC", b"gTRC", b"bTRC"] {
            tags.push((tag, curve.clone()));
        }
    }

    written(b"mntr", if gray { b"GRAY" } else { b"RGB " }, &tags)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pixel(color: [u8; 3]) -> Picture {
        Picture::drawn(1, 1, |_, _| color)
    }

    #[test]
    fn colors_are_the_same_in_another_space() {
        // As littleCMS converts them.
        let red = |space| converted(pixel([255, 0, 0]), space).bytes();
        assert_eq!(red(ColorSpace::Srgb), [255, 0, 0]);
        assert_eq!(red(ColorSpace::AdobeRgb), [219, 0, 0]);
        assert_eq!(red(ColorSpace::DisplayP3), [234, 51, 35]);
        let white = converted(pixel([255; 3]), ColorSpace::AdobeRgb).bytes();
        assert_eq!(white, [255; 3]);
    }

    #[test]
    fn a_profile_says_its_own_length() {
        for (space, gray) in [
            (ColorSpace::Srgb, false),
            (ColorSpace::AdobeRgb, false),
            (ColorSpace::Srgb, true),
        ] {
            let made = profile(space, gray);
            assert_eq!(
                made[..4],
                u32::try_from(made.len())
                    .expect("it is short")
                    .to_be_bytes()
            );
            assert_eq!(&made[36..40], b"acsp");
            assert!(made.len() < 700);
        }
    }
}
