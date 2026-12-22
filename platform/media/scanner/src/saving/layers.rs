//! A page taken apart as scanned documents are best kept: its text in full
//! detail but one color, over a soft picture of everything else. A page of
//! text comes out a tenth of its size as one picture, with sharper letters.

use super::bitmap::Bitmap;
use crate::picture::Picture;

/// What a page of text is taken apart into.
#[derive(Debug)]
pub struct Layers {
    /// Where the text is.
    pub text: Bitmap,
    pub ink: Ink,
    /// The page without its text.
    pub background: Small,
}

#[derive(Debug, PartialEq)]
pub enum Ink {
    /// All of it one color.
    One([u8; 3]),
    /// The color of the text at each place.
    Many(Small),
}

/// A small RGB picture, stretched over the page.
#[derive(Debug, PartialEq)]
pub struct Small {
    pub width: usize,
    pub height: usize,
    /// How many of the page's pixels one of its own is, each way.
    pub shrunk: usize,
    pub pixels: Vec<[u8; 3]>,
}

/// How dark something must be next to what is around it to be text, of 255.
const LEAST_CONTRAST: f64 = 26.0;

/// Detail the color of text is kept at, in dots an inch.
const INK_DPI: f64 = 20.0;

/// How much of the page must be a photo for it to be kept as one.
const PHOTO: f64 = 0.35;

/// The page's text and the rest, or `None` for one better kept whole: a photo,
/// or a page with no text. `background_dpi` is the detail kept of the rest.
pub fn taken_apart(page: &Picture, dpi: f64, background_dpi: f64) -> Option<Layers> {
    let (width, height) = (page.width() as usize, page.height() as usize);
    let brightness = page.brightnesses();
    let sums = Sums::new(&brightness, width, height);
    let reach = ((dpi * 0.08).round() as usize).max(4);
    let mut dark = by_rows(width, height, |y, row: &mut [bool]| {
        for (x, dark) in row.iter_mut().enumerate() {
            let (mean, spread) = sums.around(x, y, reach);
            let value = f64::from(brightness[y * width + x]);
            // Sauvola's threshold: lower where the page is even, so paper's
            // grain is not text.
            *dark = value < mean * (1.0 + 0.25 * (spread / 128.0 - 1.0))
                && mean - value > LEAST_CONTRAST;
        }
    });
    let photos = Photos::new(&brightness, &spread_out(&dark, width), width, dpi);
    if photos.share() > PHOTO {
        None
    } else {
        keep_text(&mut dark, width, &photos, dpi);
        if dark.iter().any(|dark| *dark) {
            let text = Bitmap::new(width, height, |x, y| dark[y * width + x]);
            let shrunk = |wanted: f64| ((dpi / wanted).round() as usize).max(1);
            Some(Layers {
                ink: ink(page, &dark, &brightness, shrunk(INK_DPI)),
                background: background(page, &dark, shrunk(background_dpi)),
                text,
            })
        } else {
            None
        }
    }
}

/// Sums of brightness and its square over any box, from four corners.
struct Sums {
    width: usize,
    height: usize,
    /// One more than the page each way.
    values: Vec<u64>,
    squares: Vec<u64>,
}

impl Sums {
    fn new(brightness: &[u8], width: usize, height: usize) -> Self {
        let mut values = vec![0; (width + 1) * (height + 1)];
        let mut squares = values.clone();
        for y in 0..height {
            let (mut value, mut square) = (0, 0);
            for x in 0..width {
                let here = u64::from(brightness[y * width + x]);
                value += here;
                square += here * here;
                let at = (y + 1) * (width + 1) + x + 1;
                values[at] = values[at - width - 1] + value;
                squares[at] = squares[at - width - 1] + square;
            }
        }
        Self {
            width,
            height,
            values,
            squares,
        }
    }

    /// The mean and spread within `reach` of a pixel.
    fn around(&self, x: usize, y: usize, reach: usize) -> (f64, f64) {
        self.within(
            x.saturating_sub(reach)..(x + reach + 1).min(self.width),
            y.saturating_sub(reach)..(y + reach + 1).min(self.height),
        )
    }

    fn within(&self, across: std::ops::Range<usize>, down: std::ops::Range<usize>) -> (f64, f64) {
        let row = self.width + 1;
        let sum = |of: &[u64]| {
            (of[down.end * row + across.end] + of[down.start * row + across.start]
                - of[down.start * row + across.end]
                - of[down.end * row + across.start]) as f64
        };
        let count = (across.len() * down.len()) as f64;
        let mean = sum(&self.values) / count;
        let variance = sum(&self.squares) / count - mean * mean;
        (mean, variance.max(0.0).sqrt())
    }
}

/// Which parts of the page are photos: uneven even where nothing is text.
struct Photos {
    /// The side of a part, in pixels.
    side: usize,
    across: usize,
    parts: Vec<bool>,
    /// The photos and the parts beside them, where a photo's edge is.
    with_edges: Vec<bool>,
}

impl Photos {
    /// `near` is the text and the blur around it.
    fn new(brightness: &[u8], near: &[bool], width: usize, dpi: f64) -> Self {
        let height = brightness.len() / width.max(1);
        let side = ((dpi * 0.1).round() as usize).max(4);
        let across = width.div_ceil(side);
        let down = height.div_ceil(side);
        let uneven = by_rows(across, down, |row, uneven: &mut [bool]| {
            for (column, uneven) in uneven.iter_mut().enumerate() {
                let xs = column * side..((column + 1) * side).min(width);
                let ys = row * side..((row + 1) * side).min(height);
                let (mut count, mut sum, mut squares) = (0_u64, 0, 0);
                for y in ys.clone() {
                    for at in y * width + xs.start..y * width + xs.end {
                        if !near[at] {
                            let value = u64::from(brightness[at]);
                            count += 1;
                            sum += value;
                            squares += value * value;
                        }
                    }
                }
                let mean = sum as f64 / count.max(1) as f64;
                let spread = (squares as f64 / count.max(1) as f64 - mean * mean)
                    .max(0.0)
                    .sqrt();
                // Paper is light and even. A photo is shaded, whatever its
                // darkest marks are.
                *uneven = count * 4 > (xs.len() * ys.len()) as u64 && mean < 235.0 && spread > 6.0;
            }
        });
        // One lone part is a stain; a photo is many together.
        let parts = beside(&uneven, across, 5);
        Self {
            side,
            across,
            with_edges: beside(&parts, across, 1),
            parts,
        }
    }

    fn share(&self) -> f64 {
        self.parts.iter().filter(|photo| **photo).count() as f64 / self.parts.len().max(1) as f64
    }

    /// Whether a pixel is in a photo or at its edge.
    fn has(&self, x: usize, y: usize) -> bool {
        self.with_edges[y / self.side * self.across + x / self.side]
    }
}

/// The parts with at least `least` set among them and the eight around them.
fn beside(parts: &[bool], across: usize, least: usize) -> Vec<bool> {
    let down = parts.len() / across.max(1);
    by_rows(across, down, |y, row: &mut [bool]| {
        for (x, made) in row.iter_mut().enumerate() {
            let set = (y.saturating_sub(1)..(y + 2).min(down))
                .flat_map(|y| {
                    (x.saturating_sub(1)..(x + 2).min(across)).map(move |x| y * across + x)
                })
                .filter(|at| parts[*at])
                .count();
            *made = set >= least;
        }
    })
}

/// Leaves only marks that could be writing or lines: not a photo's shadows,
/// nor large dark shapes.
fn keep_text(dark: &mut [bool], width: usize, photos: &Photos, dpi: f64) {
    let largest = (dpi * 1.2) as usize;
    let mut seen = vec![false; dark.len()];
    let mut mark = Vec::new();
    for start in 0..dark.len() {
        if dark[start] && !seen[start] {
            seen[start] = true;
            mark.clear();
            mark.push(start);
            let mut next = 0;
            while let Some(at) = mark.get(next).copied() {
                next += 1;
                let (x, y) = (at % width, at / width);
                for (dx, dy) in AROUND {
                    let (Some(x), Some(y)) = (x.checked_add_signed(dx), y.checked_add_signed(dy))
                    else {
                        continue;
                    };
                    let beside = y * width + x;
                    if x < width && beside < dark.len() && dark[beside] && !seen[beside] {
                        seen[beside] = true;
                        mark.push(beside);
                    }
                }
            }
            let (left, right) = ends(mark.iter().map(|at| at % width));
            let (top, bottom) = ends(mark.iter().map(|at| at / width));
            let (across, down) = (right - left + 1, bottom - top + 1);
            let is_solid = across.min(down) > largest / 4 && mark.len() * 2 > across * down;
            let in_photo = mark
                .iter()
                .filter(|at| photos.has(**at % width, **at / width))
                .count();
            if in_photo * 2 > mark.len() || (across.max(down) > largest && is_solid) {
                for at in &mark {
                    dark[*at] = false;
                }
            }
        }
    }
}

const AROUND: [(isize, isize); 8] = [
    (-1, -1),
    (0, -1),
    (1, -1),
    (-1, 0),
    (1, 0),
    (-1, 1),
    (0, 1),
    (1, 1),
];

fn ends(values: impl Iterator<Item = usize>) -> (usize, usize) {
    values.fold((usize::MAX, 0), |(least, most), value| {
        (least.min(value), most.max(value))
    })
}

/// The text's color, one for all if it is all but the same.
fn ink(page: &Picture, dark: &[bool], brightness: &[u8], shrunk: usize) -> Ink {
    // A letter's edges are half paper, so only what is inside a stroke says
    // its color, unless every stroke is too thin to have an inside.
    let width = page.width() as usize;
    let is_dark = |at: Option<usize>| at.and_then(|at| dark.get(at)) == Some(&true);
    let inside: Vec<bool> = (0..dark.len())
        .map(|at| {
            dark[at]
                && [
                    at.checked_sub(1),
                    Some(at + 1),
                    at.checked_sub(width),
                    Some(at + width),
                ]
                .into_iter()
                .all(is_dark)
        })
        .collect();
    let strokes = if inside.iter().any(|inside| *inside) {
        &inside
    } else {
        dark
    };
    let weight = |at: usize| {
        if strokes[at] {
            u64::from(255 - brightness[at]).pow(4)
        } else {
            0
        }
    };
    let small = averaged(page, shrunk, weight);
    let used: Vec<[u8; 3]> = small.0.iter().copied().flatten().collect();
    let mean: [f64; 3] = std::array::from_fn(|channel| {
        used.iter()
            .map(|color| f64::from(color[channel]))
            .sum::<f64>()
            / used.len().max(1) as f64
    });
    let far = used
        .iter()
        .filter(|color| {
            color
                .iter()
                .zip(mean)
                .any(|(value, mean)| (f64::from(*value) - mean).abs() > 48.0)
        })
        .count();
    if far * 200 <= used.len() {
        Ink::One(mean.map(|value| value.round() as u8))
    } else {
        Ink::Many(filled(small, shrunk, page))
    }
}

/// The page with its text painted over by what is around it.
fn background(page: &Picture, dark: &[bool], shrunk: usize) -> Small {
    let width = page.width() as usize;
    let near = spread_out(dark, width);
    filled(
        averaged(page, shrunk, |at| u64::from(!near[at])),
        shrunk,
        page,
    )
}

/// The text and the pixels beside it, where its blur would show as a halo.
fn spread_out(dark: &[bool], width: usize) -> Vec<bool> {
    // Two pixels each way: along each row, then down each column.
    let height = dark.len() / width.max(1);
    let across = by_rows(width, height, |y, row: &mut [bool]| {
        let dark = &dark[y * width..(y + 1) * width];
        for (x, near) in row.iter_mut().enumerate() {
            *near = dark[x.saturating_sub(2)..(x + 3).min(width)].contains(&true);
        }
    });
    by_rows(width, height, |y, row: &mut [bool]| {
        for y in y.saturating_sub(2)..(y + 3).min(height) {
            for (near, across) in row.iter_mut().zip(&across[y * width..]) {
                *near |= across;
            }
        }
    })
}

/// The page shrunk, each pixel counting by `weight`, with `None` where none
/// does; and its width.
fn averaged(
    page: &Picture,
    shrunk: usize,
    weight: impl Fn(usize) -> u64,
) -> (Vec<Option<[u8; 3]>>, usize) {
    let (width, height) = (page.width() as usize, page.height() as usize);
    let across = width.div_ceil(shrunk);
    let channels = if page.is_gray() { 1 } else { 3 };
    let mut sums = vec![([0_u64; 3], 0_u64); across * height.div_ceil(shrunk)];
    for (at, pixel) in page.samples().chunks(channels).enumerate() {
        let counts = weight(at);
        if counts > 0 {
            let (sum, count) = &mut sums[at / width / shrunk * across + at % width / shrunk];
            for (channel, sum) in sum.iter_mut().enumerate() {
                *sum += u64::from(pixel[channel % channels] / 257) * counts;
            }
            *count += counts;
        }
    }
    let averages = sums
        .into_iter()
        .map(|(sum, count)| {
            (count > 0)
                .then(|| sum.map(|sum| u8::try_from(sum / count).expect("a mean of 8-bit samples")))
        })
        .collect();
    (averages, across)
}

/// A small picture with its gaps filled from what is around them, a ring at a
/// time.
fn filled(
    (mut pixels, across): (Vec<Option<[u8; 3]>>, usize),
    shrunk: usize,
    page: &Picture,
) -> Small {
    let height = pixels.len() / across.max(1);
    let mut gaps: Vec<usize> = (0..pixels.len())
        .filter(|at| pixels[*at].is_none())
        .collect();
    while !gaps.is_empty() && gaps.len() < pixels.len() {
        let ring: Vec<(usize, [u8; 3])> = gaps
            .iter()
            .filter_map(|at| {
                let (x, y) = (at % across, at / across);
                let around: Vec<[u8; 3]> = AROUND
                    .iter()
                    .filter_map(|(dx, dy)| {
                        let x = x.checked_add_signed(*dx).filter(|x| *x < across)?;
                        let y = y.checked_add_signed(*dy).filter(|y| *y < height)?;
                        pixels[y * across + x]
                    })
                    .collect();
                let count = u32::try_from(around.len()).expect("at most eight");
                (count > 0).then(|| {
                    let mean = std::array::from_fn(|channel| {
                        let sum: u32 = around.iter().map(|color| u32::from(color[channel])).sum();
                        u8::try_from(sum / count).expect("a mean of 8-bit samples")
                    });
                    (*at, mean)
                })
            })
            .collect();
        for (at, color) in ring {
            pixels[at] = Some(color);
        }
        gaps.retain(|at| pixels[*at].is_none());
    }
    debug_assert_eq!(across, (page.width() as usize).div_ceil(shrunk));
    Small {
        width: across,
        height,
        shrunk,
        // All gaps only when nothing counted, as on a page all text.
        pixels: pixels
            .into_iter()
            .map(|pixel| pixel.unwrap_or([255; 3]))
            .collect(),
    }
}

/// Values for each pixel, made row by row on every core.
fn by_rows<T: Clone + Default + Send>(
    width: usize,
    height: usize,
    row: impl Fn(usize, &mut [T]) + Sync,
) -> Vec<T> {
    let mut made = vec![T::default(); width * height];
    let threads = std::thread::available_parallelism().map_or(1, usize::from);
    let rows = height.div_ceil(threads).max(1);
    std::thread::scope(|scope| {
        for (part, made) in made.chunks_mut(rows * width.max(1)).enumerate() {
            let row = &row;
            scope.spawn(move || {
                for (index, made) in made.chunks_mut(width.max(1)).enumerate() {
                    row(part * rows + index, made);
                }
            });
        }
    });
    made
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAPER: [u8; 3] = [240, 238, 230];

    /// Strokes 6 pixels wide, like bold letters at 300 dots an inch, in
    /// lines.
    fn is_stroke(x: usize, y: usize) -> bool {
        (40..560).contains(&x) && y % 60 > 30 && x % 24 < 6
    }

    #[test]
    fn text_of_one_color_is_a_stencil_over_clean_paper() {
        let page = Picture::drawn(600, 600, |x, y| {
            if is_stroke(x, y) {
                [20, 30, 120]
            } else {
                PAPER
            }
        });
        let layers = taken_apart(&page, 300.0, 150.0).expect("it has text");
        assert_eq!(layers.ink, Ink::One([20, 30, 120]));
        for (x, y) in [(50, 100), (50, 40), (5, 5), (300, 119)] {
            assert_eq!(layers.text.is_black(x, y), is_stroke(x, y), "{x} {y}");
        }
        assert_eq!(layers.background.width, 300);
        assert!(layers.background.pixels.iter().all(|pixel| *pixel == PAPER));
    }

    #[test]
    fn text_of_two_colors_keeps_both() {
        let page = Picture::drawn(600, 600, |x, y| match (is_stroke(x, y), y < 300) {
            (false, _) => PAPER,
            (true, true) => [200, 20, 20],
            (true, false) => [10, 10, 10],
        });
        let layers = taken_apart(&page, 300.0, 150.0).expect("it has text");
        let Ink::Many(ink) = &layers.ink else {
            panic!("one color for two");
        };
        let at = |x: usize, y: usize| ink.pixels[y / ink.shrunk * ink.width + x / ink.shrunk];
        assert_eq!(at(300, 100), [200, 20, 20]);
        assert_eq!(at(300, 500), [10, 10, 10]);
    }

    #[test]
    fn a_photo_or_an_empty_page_stays_whole() {
        let shaded = |x: usize, y: usize| [(x / 3) as u8, (y / 3) as u8, ((x + y) / 6) as u8];
        assert!(taken_apart(&Picture::drawn(600, 600, shaded), 300.0, 150.0).is_none());
        let empty = Picture::drawn(600, 600, |_, _| PAPER);
        assert!(taken_apart(&empty, 300.0, 150.0).is_none());
    }

    #[test]
    fn a_photo_on_a_page_of_text_keeps_its_shadows() {
        let in_photo = |x: usize, y: usize| x < 200 && y < 200;
        let page = Picture::drawn(600, 600, |x, y| {
            if in_photo(x, y) {
                let shade = ((x * 7 + y * 3) % 200) as u8;
                [shade, shade / 2, 60]
            } else if y > 270 && is_stroke(x, y) {
                [0; 3]
            } else {
                PAPER
            }
        });
        let layers = taken_apart(&page, 300.0, 150.0).expect("it has text");
        assert!(layers.text.is_black(50, 400));
        let marked = (0..200 * 200)
            .filter(|at| layers.text.is_black(at % 200, at / 200))
            .count();
        assert_eq!(marked, 0);
    }
}
