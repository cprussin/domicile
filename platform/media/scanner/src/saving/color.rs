//! What a file's colors mean: turning a page's sRGB into another space, and
//! the ICC profile that tells programs of it.

use crate::picture::Picture;
use crate::wire::ColorSpace;

/// Each space's red, green and blue in XYZ under ICC's light, D50, by rows.
type Matrix = [[f64; 3]; 3];

const SRGB: Matrix = [
    [0.436_065_7, 0.385_151_5, 0.143_078_4],
    [0.222_493_2, 0.716_887_0, 0.060_616_9],
    [0.013_923_9, 0.097_076_4, 0.714_098_9],
];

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

/// D50, which ICC measures colors under.
const WHITE: [f64; 3] = [0.964_202_9, 1.0, 0.824_905_4];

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
            Self::Srgb | Self::DisplayP3 => {
                if light <= 0.003_130_8 {
                    light * 12.92
                } else {
                    1.055 * light.powf(1.0 / 2.4) - 0.055
                }
            }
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
        let light: Vec<f64> = (0..=u16::MAX)
            .map(|v| {
                let v = f64::from(v) / 65_535.0;
                if v <= 0.040_45 {
                    v / 12.92
                } else {
                    ((v + 0.055) / 1.055).powf(2.4)
                }
            })
            .collect();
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

    let mut table = length(tags.len()).to_vec();
    let mut data = Vec::new();
    let start = 128 + 4 + tags.len() * 12;
    for (name, value) in &tags {
        table.extend(*name);
        table.extend(length(start + data.len()));
        table.extend(length(value.len()));
        data.extend(value);
        data.resize(data.len().next_multiple_of(4), 0);
    }

    let mut profile = length(start + data.len()).to_vec();
    profile.extend([0; 4]);
    // Version 4.3, for a display.
    profile.extend([4, 0x30, 0, 0]);
    profile.extend(b"mntr");
    profile.extend(if gray { b"GRAY" } else { b"RGB " });
    profile.extend(b"XYZ ");
    // Made at the start of 2026.
    profile.extend([0x07, 0xea, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0]);
    profile.extend(b"acsp");
    // For no platform, maker or model in particular, and to be read as seen.
    profile.resize(68, 0);
    profile.extend(WHITE.iter().flat_map(|value| fixed(*value)));
    profile.resize(128, 0);
    profile.extend(table);
    profile.extend(data);
    profile
}

fn length(value: usize) -> [u8; 4] {
    u32::try_from(value)
        .expect("a profile is short")
        .to_be_bytes()
}

/// ICC's number: 16 bits before the point and 16 after.
fn fixed(value: f64) -> [u8; 4] {
    ((value * 65_536.0).round() as i32).to_be_bytes()
}

fn xyz(values: [f64; 3]) -> Vec<u8> {
    let mut tag = b"XYZ \0\0\0\0".to_vec();
    tag.extend(values.iter().flat_map(|value| fixed(*value)));
    tag
}

/// A curve by its formula: a power alone, or one with a straight start.
fn parametric(values: &[f64]) -> Vec<u8> {
    let kind = if values.len() == 1 { 0 } else { 3 };
    let mut tag = b"para\0\0\0\0".to_vec();
    tag.extend([0, kind, 0, 0]);
    tag.extend(values.iter().flat_map(|value| fixed(*value)));
    tag
}

fn text(value: &str) -> Vec<u8> {
    let mut tag = b"mluc\0\0\0\0".to_vec();
    tag.extend(length(1));
    tag.extend(length(12));
    tag.extend(b"enUS");
    tag.extend(length(value.len() * 2));
    tag.extend(length(28));
    tag.extend(value.encode_utf16().flat_map(u16::to_be_bytes));
    tag
}

fn multiplied(a: &Matrix, b: &Matrix) -> Matrix {
    a.map(|row| std::array::from_fn(|column| (0..3).map(|at| row[at] * b[at][column]).sum()))
}

fn inverted(m: &Matrix) -> Matrix {
    let minor = |row: usize, column: usize| {
        let (r, s) = ((row + 1) % 3, (row + 2) % 3);
        let (c, d) = ((column + 1) % 3, (column + 2) % 3);
        m[r][c] * m[s][d] - m[r][d] * m[s][c]
    };
    let determinant: f64 = (0..3).map(|column| m[0][column] * minor(0, column)).sum();
    std::array::from_fn(|row| std::array::from_fn(|column| minor(column, row) / determinant))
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
            assert_eq!(made[..4], length(made.len()));
            assert_eq!(&made[36..40], b"acsp");
            assert!(made.len() < 700);
        }
    }
}
