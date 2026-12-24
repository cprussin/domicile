//! Where a card lies on a scan: its frame's four corners, and each color
//! between them.

use std::array;

use super::{patches, Known, Patch, GRAYS, MEASURED};
use crate::matrix::{applied, inverted, SRGB};
use crate::picture::{things, Picture};
use crate::srgb::sample_of;
use crate::wire::Spot;

/// How alike a scan and the card's known colors are when the card is there:
/// 1 is the same but for each channel's brightness and contrast.
pub const LIKE: f64 = 0.8;

/// The frame of an IT8.7 card, its gray strip included, in twenty-fourths of
/// its width: how tall it is, where the first color starts, and where the
/// strip does.
const TALL: f64 = 16.0;
const FIRST: f64 = 1.04;
const STRIP: f64 = 14.0;
const WIDE: f64 = GRAYS as f64;

/// The longest side, in pixels, of the copies a card is looked for on: a
/// small one to find it, and a larger one to line it up.
const LOOKED: u32 = 300;
const LINED_UP: u32 = 1200;
/// The least of a scan's longer side a card takes up.
const LEAST: f64 = 0.35;
/// One in this many of the card's colors tells well enough where it may be,
/// and this many of those places are lined up with all of them.
const FEW: usize = 6;
const LIKELY: usize = 6;
/// Where in a color lining up looks, from its middle, in shares of its side:
/// near its edges, so a box over an edge shows.
const EDGES: [(f64, f64); 5] = [
    (0.0, 0.0),
    (-0.4, -0.4),
    (0.4, -0.4),
    (0.4, 0.4),
    (-0.4, 0.4),
];

type Point = (f64, f64);
type Corners = [Point; 4];

/// The card's corners on `page`, or `None` when it shows none.
pub fn found(page: &Picture, known: &Known) -> Option<[Spot; 4]> {
    if page.is_gray() {
        return None;
    }
    let tilts = tilts(page);
    let looked = Seen::new(page.shrunk(LOOKED), known);
    let rough = tilts
        .into_iter()
        .filter_map(|tilt| looked.search(tilt))
        .max_by(|a, b| a.0.total_cmp(&b.0))?;
    let (width, height) = (looked.width, looked.height);
    let lined_up = Seen::new(page.shrunk(LINED_UP), known);
    let corners = rough
        .1
        .map(|(x, y)| (x / width * lined_up.width, y / height * lined_up.height));
    let corners = lined_up.settled(lined_up.settled(corners, as_one), alone);
    (lined_up.likeness(&corners, &EDGES) >= LIKE).then(|| {
        corners.map(|(x, y)| Spot {
            x: x / lined_up.width,
            y: y / lined_up.height,
        })
    })
}

/// How alike the colors between `corners` are to the card's, from -1 to 1.
pub fn likeness(page: &Picture, known: &Known, corners: &[Spot; 4]) -> f64 {
    let seen = Seen::new(page.shrunk(LINED_UP), known);
    let corners = corners.map(|spot| (spot.x * seen.width, spot.y * seen.height));
    seen.likeness(&corners, &EDGES[..1])
}

/// The mean of what the scanner sent for `patch`, from 0 to 1.
pub fn mean(page: &Picture, corners: &[Spot; 4], patch: Patch) -> [f64; 3] {
    let (width, height) = (f64::from(page.width()), f64::from(page.height()));
    let corners = corners.map(|spot| (spot.x * width, spot.y * height));
    let (left, top, wide, tall) = box_of(patch);
    // One sample a pixel, at least.
    let steps = |share: f64, a: Point, b: Point| {
        ((share * (a.0 - b.0).hypot(a.1 - b.1)).ceil() as usize).max(2)
    };
    let across = steps(MEASURED * wide, corners[0], corners[1]);
    let down = steps(MEASURED * tall, corners[0], corners[3]);
    let mut sum = [0.0; 3];
    for row in 0..down {
        for column in 0..across {
            let part = |at: usize, of: usize| {
                f64::midpoint(1.0, MEASURED * (2.0 * (at as f64 + 0.5) / of as f64 - 1.0))
            };
            let point = at(
                &corners,
                left + wide * part(column, across),
                top + tall * part(row, down),
            );
            for (sum, sample) in sum.iter_mut().zip(sample_at(page, point)) {
                *sum += sample;
            }
        }
    }
    sum.map(|sum| sum / (across * down) as f64)
}

/// Where a color is on the card, in shares of its frame: its left, top,
/// width and height.
fn box_of(patch: Patch) -> (f64, f64, f64, f64) {
    let (left, top, tall) = match patch {
        Patch::Color(row, column) => (FIRST + column as f64, FIRST + row as f64, 1.0),
        Patch::Gray(column) => (column as f64, STRIP, TALL - STRIP),
    };
    (left / WIDE, top / TALL, 1.0 / WIDE, tall / TALL)
}

/// The point that far across and down between the corners.
fn at([a, b, c, d]: &Corners, across: f64, down: f64) -> Point {
    let mix = |a: f64, b: f64, c: f64, d: f64| {
        (a * (1.0 - across) + b * across) * (1.0 - down) + (d * (1.0 - across) + c * across) * down
    };
    (mix(a.0, b.0, c.0, d.0), mix(a.1, b.1, c.1, d.1))
}

/// The pixel at a point, from 0 to 1, or the nearest one on the page.
fn sample_at(page: &Picture, (x, y): Point) -> [f64; 3] {
    let near = |value: f64, end: u32| (value.max(0.0) as usize).min(end as usize - 1);
    let pixel = page.pixel(near(x, page.width()), near(y, page.height()));
    array::from_fn(|channel| f64::from(pixel[channel]) / 65_535.0)
}

/// How far what is on the page is turned, in radians, less any quarter turn,
/// and not at all.
fn tilts(page: &Picture) -> Vec<f64> {
    // Things as small as a photo do not matter here, so any resolution does.
    let dpi = f64::from(page.width().max(page.height())) / 11.0;
    let mut tilts = vec![0.0];
    for thing in things(page, dpi).iter().take(3) {
        let quarter = (thing.angle + 45.0).rem_euclid(90.0) - 45.0;
        if tilts
            .iter()
            .all(|tilt: &f64| (tilt.to_degrees() - quarter).abs() > 1.0)
        {
            tilts.push(quarter.to_radians());
        }
    }
    tilts
}

/// A scan beside the colors it should show.
struct Seen {
    page: Picture,
    width: f64,
    height: f64,
    expected: Vec<Expected>,
}

/// One of the card's colors.
struct Expected {
    /// As [`box_of`] gives it.
    place: (f64, f64, f64, f64),
    /// What sRGB would send for it.
    sent: [f64; 3],
}

impl Expected {
    /// The point that far from its middle, in shares of its sides.
    fn point(&self, corners: &Corners, (across, down): (f64, f64)) -> Point {
        let (left, top, wide, tall) = self.place;
        at(
            corners,
            left + wide * (0.5 + across),
            top + tall * (0.5 + down),
        )
    }
}

impl Seen {
    fn new(page: Picture, known: &Known) -> Self {
        let into = inverted(&SRGB);
        Self {
            width: f64::from(page.width()),
            height: f64::from(page.height()),
            page,
            expected: patches()
                .filter_map(|patch| {
                    let sent = applied(&into, *known.get(&patch)?)
                        .map(|light| f64::from(sample_of(light)) / 65_535.0);
                    Some(Expected {
                        place: box_of(patch),
                        sent,
                    })
                })
                .collect(),
        }
    }

    /// How alike the page and the card are, looking at `spots` of each color.
    fn likeness(&self, corners: &Corners, spots: &[(f64, f64)]) -> f64 {
        alike(self.expected.iter().flat_map(|expected| {
            spots.iter().map(|spot| {
                let point = expected.point(corners, *spot);
                (sample_at(&self.page, point), expected.sent)
            })
        }))
    }

    /// Tries a card of every size at every place, turned by `tilt` and each
    /// quarter turn. The best, and how alike it is.
    fn search(&self, tilt: f64) -> Option<(f64, Corners)> {
        let few: Vec<&Expected> = self.expected.iter().step_by(FEW).collect();
        let mut likely: Vec<(f64, Corners)> = Vec::new();
        let longer = self.width.max(self.height);
        let mut wide = longer * LEAST;
        while wide <= longer * 1.02 {
            // No color is off by more than half its side.
            let step = wide / WIDE * 0.5;
            for quarter in 0..4 {
                let turn = tilt + f64::from(quarter) * std::f64::consts::FRAC_PI_2;
                let sized = around((0.0, 0.0), wide, turn);
                let reach = |of: fn(&Point) -> f64| {
                    sized
                        .iter()
                        .map(of)
                        .fold(0.0, |far: f64, at| far.max(at.abs()))
                };
                let spots: Vec<(Point, [f64; 3])> = few
                    .iter()
                    .map(|expected| (expected.point(&sized, (0.0, 0.0)), expected.sent))
                    .collect();
                for y in steps(reach(|point| point.1), self.height, step) {
                    for x in steps(reach(|point| point.0), self.width, step) {
                        let alike = alike(spots.iter().map(|(spot, sent)| {
                            (sample_at(&self.page, (spot.0 + x, spot.1 + y)), *sent)
                        }));
                        let corners = sized.map(|(a, b)| (a + x, b + y));
                        keep(&mut likely, (alike, corners), step * 2.0);
                    }
                }
            }
            wide *= 1.06;
        }
        likely
            .into_iter()
            .map(|(_, corners)| {
                let corners = self.settled(corners, as_one);
                (self.likeness(&corners, &EDGES), corners)
            })
            .max_by(|a, b| a.0.total_cmp(&b.0))
    }

    /// Moves the corners by `moves` for as long as it makes the card more
    /// alike.
    fn settled(&self, mut corners: Corners, moves: fn(&Corners, f64) -> Vec<Corners>) -> Corners {
        let side = (corners[0].0 - corners[1].0).hypot(corners[0].1 - corners[1].1) / WIDE;
        let mut alike = self.likeness(&corners, &EDGES);
        let mut step = side / 2.0;
        while step > 0.2 {
            let better = moves(&corners, step)
                .into_iter()
                .map(|moved| (self.likeness(&moved, &EDGES), moved))
                .max_by(|a, b| a.0.total_cmp(&b.0));
            match better {
                Some((more, moved)) if more > alike => {
                    alike = more;
                    corners = moved;
                }
                _ => step /= 2.0,
            }
        }
        corners
    }
}

/// The corners of a card `wide` pixels across round `middle`, turned.
fn around(middle: Point, wide: f64, turn: f64) -> Corners {
    let (sin, cos) = turn.sin_cos();
    let (x, y) = (wide / 2.0, wide * TALL / WIDE / 2.0);
    [(-x, -y), (x, -y), (x, y), (-x, y)]
        .map(|(x, y)| (middle.0 + x * cos - y * sin, middle.1 + x * sin + y * cos))
}

/// Each way to move the card by about `step` pixels: aside, larger or
/// turned.
fn as_one(corners: &Corners, step: f64) -> Vec<Corners> {
    let middle = (
        corners.iter().map(|corner| corner.0).sum::<f64>() / 4.0,
        corners.iter().map(|corner| corner.1).sum::<f64>() / 4.0,
    );
    let far = (corners[0].0 - middle.0).hypot(corners[0].1 - middle.1);
    [-step, step]
        .into_iter()
        .flat_map(|way| {
            let share = way / far;
            [
                corners.map(|(x, y)| (x + way, y)),
                corners.map(|(x, y)| (x, y + way)),
                corners.map(|(x, y)| (x + (x - middle.0) * share, y + (y - middle.1) * share)),
                corners.map(|(x, y)| (x - (y - middle.1) * share, y + (x - middle.0) * share)),
            ]
        })
        .collect()
}

/// Each way to move one corner by `step` pixels.
fn alone(corners: &Corners, step: f64) -> Vec<Corners> {
    (0..4)
        .flat_map(|index| {
            [(-step, 0.0), (step, 0.0), (0.0, -step), (0.0, step)].map(|(x, y)| {
                let mut moved = *corners;
                moved[index].0 += x;
                moved[index].1 += y;
                moved
            })
        })
        .collect()
}

/// Puts a place among the likely ones, best first, unless one less than
/// `apart` pixels away is better.
fn keep(likely: &mut Vec<(f64, Corners)>, (alike, corners): (f64, Corners), apart: f64) {
    if likely.len() < LIKELY || alike > likely[LIKELY - 1].0 {
        let near = |other: &Corners| {
            other
                .iter()
                .zip(corners)
                .all(|(a, b)| (a.0 - b.0).hypot(a.1 - b.1) < apart)
        };
        match likely.iter().position(|(_, other)| near(other)) {
            Some(place) if likely[place].0 >= alike => return,
            Some(place) => {
                likely.remove(place);
            }
            None => {}
        }
        let place = likely.partition_point(|(more, _)| *more >= alike);
        likely.insert(place, (alike, corners));
        likely.truncate(LIKELY);
    }
}

/// Where to put the middle of something that reaches `reach` either way, for
/// it to be anywhere from 0 to `end`.
fn steps(reach: f64, end: f64, step: f64) -> impl Iterator<Item = f64> {
    let count = ((end - 2.0 * reach) / step).max(0.0).ceil() as usize;
    (0..=count).map(move |at| reach + at as f64 * step)
}

/// How alike what was sent and what was expected are, over all three
/// channels, from -1 to 1.
fn alike(colors: impl Iterator<Item = ([f64; 3], [f64; 3])>) -> f64 {
    let mut channels = [Alike::default(); 3];
    for (sent, expected) in colors {
        for (channel, (sent, expected)) in channels.iter_mut().zip(sent.into_iter().zip(expected)) {
            channel.add(sent, expected);
        }
    }
    channels.iter().map(Alike::share).sum::<f64>() / 3.0
}

/// How far two lists of numbers rise and fall together.
#[derive(Clone, Copy, Default)]
struct Alike {
    count: f64,
    one: f64,
    other: f64,
    one_squared: f64,
    other_squared: f64,
    both: f64,
}

impl Alike {
    fn add(&mut self, one: f64, other: f64) {
        self.count += 1.0;
        self.one += one;
        self.other += other;
        self.one_squared += one * one;
        self.other_squared += other * other;
        self.both += one * other;
    }

    /// Their correlation. Nothing is like a page of one color.
    fn share(&self) -> f64 {
        let spread = |sum: f64, squared: f64| self.count * squared - sum * sum;
        let spreads = spread(self.one, self.one_squared) * spread(self.other, self.other_squared);
        if spreads <= 1e-12 {
            0.0
        } else {
            (self.count * self.both - self.one * self.other) / spreads.sqrt()
        }
    }
}
