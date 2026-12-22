//! Brightness and color, by one table a channel.

use super::{sample, Picture};
use crate::wire::{Fix, Histogram, Levels, Recipe};

/// How many pixels of `picture` have each 8-bit value of each color, turned
/// over first if `negative`. Gray counts as all three.
pub fn histogram(picture: &Picture, negative: bool) -> Histogram {
    let count = |channel: usize| {
        let mut bins = vec![0_u32; 256];
        for pixel in picture.samples.chunks_exact(picture.channels) {
            let value = usize::from(pixel[channel.min(picture.channels - 1)] >> 8);
            bins[if negative { 255 - value } else { value }] += 1;
        }
        bins
    };
    Histogram {
        red: count(0),
        green: count(1),
        blue: count(2),
    }
}

/// `picture` with the recipe's tones, where `histogram` is its own.
pub fn toned(picture: Picture, recipe: &Recipe, histogram: &Histogram) -> Picture {
    let fix = fix_for(recipe.fix, histogram);
    let colors = [
        (&histogram.red, recipe.levels.red),
        (&histogram.green, recipe.levels.green),
        (&histogram.blue, recipe.levels.blue),
    ];
    let tables: Vec<Vec<u16>> = colors
        .into_iter()
        .take(picture.channels)
        .map(|(bins, own)| table(recipe, stretch(fix, bins), own))
        .collect();
    let mix = (picture.channels == 3 && (recipe.saturation != 0.0 || recipe.hue != 0.0))
        .then(|| mix(recipe.saturation, recipe.hue));
    picture.by_rows(|y, row| {
        let from = &picture.samples[y * picture.row()..][..picture.row()];
        for (index, (to, from)) in row.iter_mut().zip(from).enumerate() {
            *to = tables[index % picture.channels][usize::from(*from)];
        }
        if let Some(mix) = &mix {
            for pixel in row.as_chunks_mut::<3>().0 {
                let old = pixel.map(f32::from);
                for (to, weights) in pixel.iter_mut().zip(mix) {
                    *to = (0..3)
                        .map(|channel| weights[channel] * old[channel])
                        .sum::<f32>()
                        .round() as u16;
                }
            }
        }
    })
}

/// What each sample of one channel becomes, once `black` and `white` are.
fn table(recipe: &Recipe, (black, white): (f32, f32), own: Levels) -> Vec<u16> {
    let contrast = if recipe.contrast >= 0.0 {
        1.0 + recipe.contrast / 40.0
    } else {
        1.0 + recipe.contrast / 110.0
    };
    (0..=u16::MAX)
        .map(|value| {
            let scanned = f32::from(value) / f32::from(u16::MAX);
            let seen = if recipe.negative {
                1.0 - scanned
            } else {
                scanned
            };
            let fixed = (seen - black) / (white - black);
            let level = leveled(leveled(fixed, own), recipe.levels.all);
            sample((level - 0.5) * contrast + 0.5 + recipe.brightness / 200.0)
        })
        .collect()
}

/// `histogram` once its colors are stretched by `fix`, as the levels see them.
pub fn fixed(histogram: &Histogram, fix: Fix) -> Histogram {
    let fix = fix_for(fix, histogram);
    let moved = |bins: &[u32]| {
        let (black, white) = stretch(fix, bins);
        let mut fixed = vec![0; bins.len()];
        for (value, count) in bins.iter().enumerate() {
            let value = (value as f32 / 255.0 - black) / (white - black);
            fixed[(value.clamp(0.0, 1.0) * 255.0).round() as usize] += count;
        }
        fixed
    };
    Histogram {
        red: moved(&histogram.red),
        green: moved(&histogram.green),
        blue: moved(&histogram.blue),
    }
}

/// The fix that suits a page: a photo asked to be fixed as paper has none, and
/// would lose its sky.
fn fix_for(fix: Fix, histogram: &Histogram) -> Fix {
    let has_paper = [&histogram.red, &histogram.green, &histogram.blue]
        .into_iter()
        .all(|bins| {
            let (_, white) = stretch(Fix::Paper, bins);
            let white = (white * 255.0) as usize;
            let near = &bins[white.saturating_sub(8)..(white + 9).min(bins.len())];
            // Paper is one shade; a photo's light parts are many.
            count(near) >= count(bins) * 0.25
        });
    match fix {
        Fix::Paper if !has_paper => Fix::Picture,
        _ => fix,
    }
}

fn count(bins: &[u32]) -> f64 {
    bins.iter().map(|count| f64::from(*count)).sum()
}

/// The scanned values `fix` makes black and white, for one color.
fn stretch(fix: Fix, bins: &[u32]) -> (f32, f32) {
    match fix {
        Fix::Off => (0.0, 1.0),
        // Paper is most of a page, so much of its brightest part is white.
        Fix::Paper => ends(bins, 0.004, 0.3),
        Fix::Picture => ends(bins, 0.004, 0.01),
    }
}

/// `value` where `levels` has black at 0, white at 1 and its gamma between.
fn leveled(value: f32, levels: Levels) -> f32 {
    ((value - levels.black) / (levels.white - levels.black).max(1.0 / 255.0))
        .clamp(0.0, 1.0)
        .powf(1.0 / levels.gamma.max(0.01))
}

/// The darkest and brightest values, past the `dark` and `bright` shares of
/// the pixels at each end.
fn ends(bins: &[u32], dark: f64, bright: f64) -> (f32, f32) {
    let total = count(bins);
    let past = |share: f64, values: Vec<usize>| {
        let mut seen = 0.0;
        values.into_iter().find(|value| {
            seen += f64::from(bins[*value]);
            seen >= total * share && seen > 0.0
        })
    };
    match (
        past(dark, (0..bins.len()).collect()),
        past(bright, (0..bins.len()).rev().collect()),
    ) {
        (Some(black), Some(white)) if white >= black + 8 => {
            (black as f32 / 255.0, white as f32 / 255.0)
        }
        // Too few shades to stretch, such as a blank page.
        _ => (0.0, 1.0),
    }
}

/// The weight of each old color in each new one. Turns the hue about gray,
/// as the W3C's `hue-rotate` does, after changing the saturation.
fn mix(saturation: f32, hue: f32) -> [[f32; 3]; 3] {
    const EYE: [f32; 3] = [0.299, 0.587, 0.114];
    // How each color shifts for the sine of the turn.
    const SINE: [[f32; 3]; 3] = [
        [-0.213, -0.715, 0.928],
        [0.143, 0.140, -0.283],
        [-0.787, 0.715, 0.072],
    ];
    let (sin, cos) = hue.to_radians().sin_cos();
    let color = 1.0 + saturation / 100.0;
    std::array::from_fn(|to| {
        std::array::from_fn(|from| {
            let own = if to == from { 1.0 } else { 0.0 };
            EYE[from] + color * (cos * (own - EYE[from]) + sin * SINE[to][from])
        })
    })
}

#[cfg(test)]
mod tests {
    use super::super::tests::{bytes, color, gray};
    use super::*;

    fn made(picture: &Picture, recipe: &Recipe) -> Vec<u8> {
        let histogram = histogram(picture, recipe.negative);
        bytes(&toned(picture.clone(), recipe, &histogram))
    }

    #[test]
    fn a_negative_turns_over() {
        let recipe = Recipe {
            negative: true,
            ..Recipe::default()
        };
        assert_eq!(made(&gray(&[[0, 100, 255]]), &recipe), [255, 155, 0]);
        assert_eq!(histogram(&gray(&[[0]]), true).green[255], 1);
    }

    #[test]
    fn the_histogram_is_of_the_fixed_colors() {
        let faded = histogram(&gray(&[[50, 100, 150]]), false);
        assert_eq!(fixed(&faded, Fix::Off), faded);
        let fixed = fixed(&faded, Fix::Picture);
        assert_eq!([fixed.red[0], fixed.red[127], fixed.red[255]], [1, 1, 1]);
    }

    #[test]
    fn a_photo_fixed_as_paper_keeps_its_light_parts() {
        let sky: [u8; 200] = std::array::from_fn(|shade| shade as u8 + 50);
        let photo = gray(&[sky]);
        let made = |fix| {
            made(
                &photo,
                &Recipe {
                    fix,
                    ..Recipe::default()
                },
            )
        };
        assert_eq!(made(Fix::Paper), made(Fix::Picture));
    }

    #[test]
    fn brightness_and_contrast_move_the_tones() {
        let page = gray(&[[0, 100, 128, 200]]);
        let brighter = Recipe {
            brightness: 100.0,
            ..Recipe::default()
        };
        assert_eq!(made(&page, &brighter), [128, 228, 255, 255]);
        let harder = Recipe {
            contrast: 40.0,
            ..Recipe::default()
        };
        assert_eq!(made(&page, &harder), [0, 73, 129, 255]);
    }

    #[test]
    fn levels_set_black_white_and_the_middle() {
        let mut recipe = Recipe::default();
        recipe.levels.all = Levels {
            black: 0.2,
            gamma: 1.0,
            white: 0.8,
        };
        assert_eq!(made(&gray(&[[0, 51, 204, 255]]), &recipe), [0, 0, 255, 255]);
        recipe.levels.all = Levels {
            black: 0.0,
            gamma: 2.0,
            white: 1.0,
        };
        assert_eq!(made(&gray(&[[64]]), &recipe), [128]);
        recipe = Recipe::default();
        recipe.levels.red.white = 0.5;
        assert_eq!(made(&color(&[[[64, 64, 64]]]), &recipe), [128, 64, 64]);
    }

    #[test]
    fn a_fix_stretches_faded_tones_and_leaves_a_blank_page() {
        let recipe = Recipe {
            fix: Fix::Picture,
            ..Recipe::default()
        };
        assert_eq!(made(&gray(&[[51, 100, 204]]), &recipe), [0, 82, 255]);
        assert_eq!(made(&gray(&[[250, 251, 252]]), &recipe), [250, 251, 252]);
    }

    #[test]
    fn saturation_and_hue_keep_gray_gray() {
        let page = color(&[[[200, 100, 50], [80, 80, 80]]]);
        let dull = Recipe {
            saturation: -100.0,
            ..Recipe::default()
        };
        assert_eq!(made(&page, &dull), [124, 124, 124, 80, 80, 80]);
        let turned = Recipe {
            hue: 120.0,
            ..Recipe::default()
        };
        let turned = made(&page, &turned);
        // Orange turns green.
        assert!(turned[1] > turned[0] && turned[1] > turned[2], "{turned:?}");
        assert_eq!(turned[3..], [80, 80, 80]);
    }
}
