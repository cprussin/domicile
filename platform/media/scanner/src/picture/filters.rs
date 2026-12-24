//! Filters: softening, sharpening, and cleaning up what the scanner saw.

use super::{brightness, Picture};
use crate::wire::Recipe;

/// Darker than this at the page's edge is not paper.
const DARK: f32 = 0.45;

type Step<'a> = &'a dyn Fn(&Picture) -> Picture;

/// `picture` cleaned as the recipe says, before its tones change.
pub fn cleaned(picture: Picture, recipe: &Recipe, dpi: f64) -> Picture {
    let steps: [(bool, Step<'_>); 6] = [
        (recipe.specks > 0.0, &|picture| {
            without_specks(picture, recipe.specks, dpi)
        }),
        (recipe.grain > 0.0, &|picture| {
            without_grain(picture, recipe.grain)
        }),
        (recipe.dots_per_inch > 0.0, &|picture| {
            // Wide enough that a printed dot and its gap mix.
            blurred(picture, 0.45 * dpi / recipe.dots_per_inch)
        }),
        (recipe.soften > 0.0, &|picture| {
            blurred(picture, f64::from(recipe.soften) / 100.0 * 0.03 * dpi)
        }),
        (recipe.even_fold, &evenly_lit),
        (recipe.whiten_edges, &with_white_edges),
    ];
    steps
        .into_iter()
        .filter(|(wanted, _)| *wanted)
        .fold(picture, |picture, (_, step)| step(&picture))
}

/// `picture` with its edges harder by `amount` percent.
pub fn sharpened(picture: Picture, amount: f32, dpi: f64) -> Picture {
    let spread = 0.003 * dpi;
    // Below that, a small preview has no edges to show it on.
    if amount <= 0.0 || spread < 0.3 {
        picture
    } else {
        let soft = blurred(&picture, spread);
        let gain = amount / 50.0;
        picture.by_rows(|y, row| {
            let at = y * picture.row();
            for (x, to) in row.iter_mut().enumerate() {
                let value = f32::from(picture.samples[at + x]);
                let edge = value - f32::from(soft.samples[at + x]);
                *to = (value + edge * gain).round() as u16;
            }
        })
    }
}

/// `picture` blurred as by a Gaussian of `spread` pixels: three box blurs
/// each way, whose time does not grow with the spread. Past the picture's own
/// size it is all one color.
pub fn blurred(picture: &Picture, spread: f64) -> Picture {
    let spread = spread.min(picture.width.max(picture.height) as f64);
    // A box's own spread, squared: three add up to the one asked for.
    let square = spread * spread / 3.0;
    let whole = (((12.0 * square + 1.0).sqrt() - 1.0) / 2.0).floor();
    let part = (2.0 * whole + 1.0) * (square - whole * (whole + 1.0) / 3.0)
        / (2.0 * ((whole + 1.0).powi(2) - square));
    let across = |picture: Picture| (0..3).fold(picture, |picture, _| boxed(&picture, whole, part));
    transposed(&across(transposed(&across(picture.clone()))))
}

/// Each sample as the mean of those up to `whole` pixels to its sides, and of
/// `part` of the next two.
fn boxed(picture: &Picture, whole: f64, part: f64) -> Picture {
    let total = 2.0 * (whole + part) + 1.0;
    let whole = whole as isize;
    let (width, channels) = (picture.width, picture.channels);
    picture.by_rows(|y, row| {
        let from = &picture.samples[y * picture.row()..][..picture.row()];
        for channel in 0..channels {
            let at = |x: isize| {
                let x = usize::try_from(x).unwrap_or(0).min(width - 1);
                f64::from(from[x * channels + channel])
            };
            let mut sum: f64 = (-whole..=whole).map(at).sum();
            for x in 0..width {
                let middle = x as isize;
                let ends = at(middle - whole - 1) + at(middle + whole + 1);
                row[x * channels + channel] = ((sum + part * ends) / total).round() as u16;
                sum += at(middle + whole + 1) - at(middle - whole);
            }
        }
    })
}

/// `picture` with its rows as columns.
fn transposed(picture: &Picture) -> Picture {
    Picture::made(picture.height, picture.width, picture.channels, |y, row| {
        for (x, pixel) in row.chunks_exact_mut(picture.channels).enumerate() {
            pixel.copy_from_slice(picture.pixel(y, x));
        }
    })
}

/// Replaces each sample that stands out from those around it. More `strength`
/// takes fainter specks.
fn without_specks(picture: &Picture, strength: f32, dpi: f64) -> Picture {
    let stands_out = (0.04 + 0.5 * (1.0 - strength / 100.0)) * f32::from(u16::MAX);
    let reach = ((0.004 * dpi).round() as usize).clamp(1, 3);
    against_the_middle(picture, reach, |value, middle| {
        if (value - middle).abs() > stands_out {
            middle
        } else {
            value
        }
    })
}

/// Moves each sample `strength` percent of the way to the middle one of
/// those around it.
fn without_grain(picture: &Picture, strength: f32) -> Picture {
    against_the_middle(picture, 1, |value, middle| {
        value + (middle - value) * strength / 100.0
    })
}

/// Each sample as `made` of it and the median of those within `reach`.
fn against_the_middle(
    picture: &Picture,
    reach: usize,
    made: impl Fn(f32, f32) -> f32 + Sync,
) -> Picture {
    picture.by_rows(|y, row| {
        let mut near = Vec::with_capacity((2 * reach + 1).pow(2));
        for (x, pixel) in row.chunks_exact_mut(picture.channels).enumerate() {
            for (channel, to) in pixel.iter_mut().enumerate() {
                near.clear();
                for y in y.saturating_sub(reach)..=(y + reach).min(picture.height - 1) {
                    for x in x.saturating_sub(reach)..=(x + reach).min(picture.width - 1) {
                        near.push(picture.pixel(x, y)[channel]);
                    }
                }
                let half = near.len() / 2;
                let middle = *near.select_nth_unstable(half).1;
                let value = picture.pixel(x, y)[channel];
                *to = made(f32::from(value), f32::from(middle)).round() as u16;
            }
        }
    })
}

/// `picture` with each column's paper as bright as the brightest's, which
/// lifts the shadow of a book's fold.
fn evenly_lit(picture: &Picture) -> Picture {
    let columns = transposed(picture);
    // The paper is brighter than the ink, so most of a column is as bright.
    let paper: Vec<f32> = (0..picture.width)
        .map(|x| {
            let mut column: Vec<f32> = (0..picture.height)
                .map(|y| brightness(columns.pixel(y, x)))
                .collect();
            let at = column.len() * 4 / 5;
            *column.select_nth_unstable_by(at, f32::total_cmp).1
        })
        .collect();
    let brightest = paper.iter().copied().fold(0.0, f32::max);
    picture.by_rows(|y, row| {
        for (x, pixel) in row.chunks_exact_mut(picture.channels).enumerate() {
            // Darker than a quarter is a picture, or nothing.
            let gain = (brightest / paper[x].max(f32::EPSILON)).min(4.0);
            for (to, from) in pixel.iter_mut().zip(picture.pixel(x, y)) {
                *to = (f32::from(*from) * gain).round() as u16;
            }
        }
    })
}

/// `picture` with what is dark and touches its edges made white: the gap
/// round a page.
fn with_white_edges(picture: &Picture) -> Picture {
    let (width, height) = (picture.width, picture.height);
    let mut made = picture.clone();
    let mut seen = vec![false; width * height];
    let mut next: Vec<(usize, usize)> = (0..width)
        .flat_map(|x| [(x, 0), (x, height - 1)])
        .chain((0..height).flat_map(|y| [(0, y), (width - 1, y)]))
        .collect();
    while let Some((x, y)) = next.pop() {
        if !seen[y * width + x] && brightness(picture.pixel(x, y)) < DARK {
            seen[y * width + x] = true;
            let at = y * picture.row() + x * picture.channels;
            made.samples[at..at + picture.channels].fill(u16::MAX);
            next.extend([
                (x.saturating_sub(1), y),
                ((x + 1).min(width - 1), y),
                (x, y.saturating_sub(1)),
                (x, (y + 1).min(height - 1)),
            ]);
        }
    }
    made
}

#[cfg(test)]
mod tests {
    use super::super::tests::{bytes, gray};
    use super::*;

    #[test]
    fn a_blur_spreads_a_dot_and_keeps_its_light() {
        let mut page = gray(&[[0; 21]; 21]);
        page.samples[10 * 21 + 10] = u16::MAX;
        let soft = blurred(&page, 1.5);
        let light: u32 = soft.samples.iter().map(|v| u32::from(*v)).sum();
        assert!(light.abs_diff(u32::from(u16::MAX)) < 300, "{light}");
        // A Gaussian's peak is 1 / (2 pi spread^2).
        let peak = f64::from(soft.pixel(10, 10)[0]) / f64::from(u16::MAX);
        assert!((peak - 0.0707).abs() < 0.01, "{peak}");
        // As far across as down, but for rounding.
        assert!(soft.pixel(9, 10)[0].abs_diff(soft.pixel(10, 11)[0]) <= 2);
    }

    #[test]
    fn an_even_picture_blurs_to_itself() {
        let page = gray(&[[100; 9]; 4]);
        assert_eq!(blurred(&page, 7.3), page);
    }

    #[test]
    fn a_blur_wider_than_the_picture_ends() {
        let page = gray(&[[100; 9]; 4]);
        assert_eq!(blurred(&page, 1e30), page);
    }

    #[test]
    fn sharpening_deepens_an_edge() {
        let page = gray(&[[50, 50, 50, 50, 200, 200, 200, 200]; 5]);
        let sharp = sharpened(page.clone(), 100.0, 300.0);
        assert!(sharp.pixel(3, 2)[0] < page.pixel(3, 2)[0]);
        assert!(sharp.pixel(4, 2)[0] > page.pixel(4, 2)[0]);
        assert_eq!(sharp.pixel(0, 2), page.pixel(0, 2));
        assert_eq!(sharpened(page.clone(), 100.0, 75.0), page);
    }

    #[test]
    fn a_speck_goes_and_a_line_stays() {
        let mut page = gray(&[[255; 9]; 9]);
        page.samples[4 * 9 + 2] = 0;
        for y in 0..9 {
            page.samples[y * 9 + 6..y * 9 + 8].fill(0);
        }
        let clean = without_specks(&page, 50.0, 100.0);
        assert_eq!(clean.pixel(2, 4), [u16::MAX]);
        assert_eq!(clean.pixel(6, 4), [0]);
        assert_eq!(clean.pixel(7, 4), [0]);
    }

    #[test]
    fn grain_is_evened_out_by_its_strength() {
        let mut page = gray(&[[100; 5]; 5]);
        page.samples[12] = 257 * 120;
        assert_eq!(bytes(&without_grain(&page, 50.0))[12], 110);
    }

    #[test]
    fn a_fold_is_lit_as_the_rest() {
        let page = gray(&[[200, 100, 200]; 10]);
        assert_eq!(bytes(&evenly_lit(&page)), [200; 30]);
    }

    #[test]
    fn dark_edges_turn_white_and_ink_stays() {
        let page = gray(&[
            [0, 0, 0, 0, 0],
            [0, 255, 255, 255, 0],
            [255, 255, 10, 255, 255],
            [255, 255, 255, 255, 255],
        ]);
        let clean = bytes(&with_white_edges(&page));
        assert_eq!(clean.iter().filter(|v| **v < 255).count(), 1);
        assert_eq!(clean[12], 10);
    }
}
