//! Turns a scanner's colors into sRGB, by the ICC profile that measures them.

use std::path::Path;

use moxcms::{ColorProfile, Layout, RenderingIntent, TransformOptions};

use super::{BadPicture, Picture};
use crate::srgb::{light, sample_of};
use crate::wire::Intent;

/// The pixels converted at a time.
const AT_ONCE: usize = 64 * 1024;

/// `picture`, scanned in the colors of the profile at `path`, in sRGB. Gray
/// and black and white scans have no colors to match.
pub fn matched(
    picture: Picture,
    path: &Path,
    intent: Intent,
    match_black: bool,
) -> Result<Picture, BadPicture> {
    let profile = std::fs::read(path).map_err(BadPicture::NoProfile)?;
    let profile = ColorProfile::new_from_slice(&profile).map_err(BadPicture::Profile)?;
    let convert = profile
        .create_transform_16bit(
            Layout::Rgb,
            &ColorProfile::new_srgb(),
            Layout::Rgb,
            TransformOptions {
                rendering_intent: match intent {
                    Intent::Perceptual => RenderingIntent::Perceptual,
                    Intent::Relative => RenderingIntent::RelativeColorimetric,
                    Intent::Absolute => RenderingIntent::AbsoluteColorimetric,
                    Intent::Saturation => RenderingIntent::Saturation,
                },
                ..TransformOptions::default()
            },
        )
        .map_err(BadPicture::Profile)?;
    if picture.is_gray() {
        Ok(picture)
    } else {
        let converted = |from: &[u16]| {
            let mut into = vec![0; from.len()];
            convert
                .transform(from, &mut into)
                .map(|()| into)
                .map_err(BadPicture::Profile)
        };
        let mut samples = Vec::with_capacity(picture.samples.len());
        for pixels in picture.samples.chunks(AT_ONCE * 3) {
            samples.extend(converted(pixels)?);
        }
        if match_black {
            darkened(&mut samples, &converted(&[0; 3])?);
        }
        Ok(Picture { samples, ..picture })
    }
}

/// Stretches `samples` so that what is as dark as `darkest` turns black and
/// white stays.
fn darkened(samples: &mut [u16], darkest: &[u16]) {
    let black = darkest.iter().map(|sample| light(*sample)).sum::<f64>() / 3.0;
    let table: Vec<u16> = (0..=u16::MAX)
        .map(|sample| sample_of(((light(sample) - black) / (1.0 - black)).max(0.0)))
        .collect();
    for sample in samples {
        *sample = table[usize::from(*sample)];
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::saving::color::{converted, profile};
    use crate::wire::ColorSpace;
    use moxcms::ToneReprCurve;

    fn matched_by(profile: &[u8], color: [u8; 3], intent: Intent, match_black: bool) -> Vec<u8> {
        let file = tempfile::NamedTempFile::new().expect("a temporary file");
        std::fs::write(file.path(), profile).expect("it is this test's");
        matched(
            Picture::drawn(1, 1, |_, _| color),
            file.path(),
            intent,
            match_black,
        )
        .expect("a scanner's profile")
        .bytes()
    }

    #[test]
    fn colors_come_back_from_the_scanners_space() {
        let adobe = profile(ColorSpace::AdobeRgb, false);
        for color in [[255, 0, 0], [30, 90, 200], [128, 128, 128]] {
            let scanned = converted(Picture::drawn(1, 1, |_, _| color), ColorSpace::AdobeRgb);
            let scanned: [u8; 3] = scanned.bytes().try_into().expect("a pixel");
            let back = matched_by(&adobe, scanned, Intent::Relative, false);
            for (back, sent) in back.into_iter().zip(color) {
                assert!(back.abs_diff(sent) <= 1, "{back} for {sent}");
            }
        }
    }

    #[test]
    fn the_darkest_the_scanner_sees_can_turn_black() {
        // A scanner that sends 0 for a dark gray.
        let mut dull = ColorProfile::new_srgb();
        let curve = ToneReprCurve::Lut(vec![6_554, 65_535]);
        dull.cicp = None;
        dull.red_trc = Some(curve.clone());
        dull.green_trc = Some(curve.clone());
        dull.blue_trc = Some(curve);
        let dull = dull.encode().expect("a profile");
        let shown = |match_black| matched_by(&dull, [0; 3], Intent::Relative, match_black);
        // As littleCMS converts it.
        assert_eq!(shown(false), [89; 3]);
        assert_eq!(shown(true), [0; 3]);
        assert_eq!(
            matched_by(&dull, [255; 3], Intent::Relative, true),
            [255; 3]
        );
    }

    #[test]
    fn a_file_that_is_no_profile_is_refused() {
        let gray = Picture::drawn_gray(1, 1, |_, _| 7);
        let matched = |path: &str| matched(gray.clone(), Path::new(path), Intent::Relative, false);
        assert!(matches!(matched("/nowhere"), Err(BadPicture::NoProfile(_))));
        assert!(matches!(
            matched("/etc/hostname"),
            Err(BadPicture::Profile(_))
        ));
    }
}
