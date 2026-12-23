//! Works out what a scanner does to light: a curve for each channel, then a
//! mix of the three.

use std::array;

use super::difference::{lab, Lab};
use super::{Patch, Seen, CLIPPED, GRAYS};
use crate::matrix::{applied, inverted, Matrix, SRGB};

/// The fewest grays a curve is drawn through.
const LEAST: usize = GRAYS - 4;
/// Rounds of fitting the mix. It settles in far fewer.
const ROUNDS: usize = 20;
/// Rounds of drawing the curves again. The first few do most.
const REDRAWN: usize = 8;
/// The brightest grays, whose slope says what lies above them.
const TOP: usize = 4;

/// Turns what a scanner sends into the light it saw.
pub struct Scanner {
    pub curves: [Curve; 3],
    pub matrix: Matrix,
}

impl Scanner {
    /// The XYZ of what it sent, each from 0 to 1.
    pub fn color(&self, sent: [f64; 3]) -> [f64; 3] {
        applied(&self.matrix, self.lights(sent))
    }

    fn lights(&self, sent: [f64; 3]) -> [f64; 3] {
        array::from_fn(|channel| self.curves[channel].light(sent[channel]))
    }
}

/// The light each value of a channel stands for.
///
/// It is kept as its cube root, which scanners' values nearly follow, so
/// straight lines between the grays are close.
pub struct Curve {
    /// Values and roots, both rising.
    points: Vec<(f64, f64)>,
    /// How the root goes on above the last point.
    slope: f64,
}

impl Curve {
    /// Through each gray's value and light.
    fn through(mut grays: Vec<(f64, f64)>) -> Self {
        grays.sort_by(|a, b| a.0.total_cmp(&b.0));
        // Grays out of order, by noise or dust, become their mean.
        let mut groups: Vec<(f64, f64, f64)> = Vec::new();
        for (value, light) in grays {
            let mut group = (value, light.max(0.0).cbrt(), 1.0);
            while let Some(last) = groups.pop_if(|last| last.1 >= group.1 || last.0 >= group.0) {
                let count = last.2 + group.2;
                let mean = |a: f64, b: f64| (a * last.2 + b * group.2) / count;
                group = (mean(last.0, group.0), mean(last.1, group.1), count);
            }
            groups.push(group);
        }
        let points: Vec<(f64, f64)> = groups.iter().map(|group| (group.0, group.1)).collect();
        Self {
            slope: slope(&points[points.len().saturating_sub(TOP)..]),
            points,
        }
    }

    /// The light `value` stands for, from 0 to 1.
    pub fn light(&self, value: f64) -> f64 {
        let next = self.points.partition_point(|point| point.0 < value);
        let root = match (
            next.checked_sub(1).map(|at| self.points[at]),
            self.points.get(next),
        ) {
            (Some(below), Some(above)) => {
                below.1 + (above.1 - below.1) * (value - below.0) / (above.0 - below.0)
            }
            (Some(last), None) => last.1 + self.slope * (value - last.0),
            // Darker than the card's black: down to none.
            (None, Some(first)) if first.0 > 0.0 => first.1 * value / first.0,
            (None, _) => self.points.first().map_or(0.0, |first| first.1),
        };
        root.powi(3)
    }
}

/// The slope of the line that fits the points best.
fn slope(points: &[(f64, f64)]) -> f64 {
    let count = points.len() as f64;
    let mean = |of: fn(&(f64, f64)) -> f64| points.iter().map(of).sum::<f64>() / count;
    let (x, y) = (mean(|point| point.0), mean(|point| point.1));
    let along: f64 = points.iter().map(|point| (point.0 - x).powi(2)).sum();
    if along == 0.0 {
        0.0
    } else {
        points
            .iter()
            .map(|point| (point.0 - x) * (point.1 - y))
            .sum::<f64>()
            / along
    }
}

/// The scanner that sends what was seen, as near as looks can tell. `None`
/// when too many grays are as bright as it can send.
pub fn fitted(seen: &[Seen]) -> Option<Scanner> {
    let told: Vec<&Seen> = seen
        .iter()
        .filter(|seen| seen.sent.iter().all(|value| *value < CLIPPED))
        .collect();
    let grays: Vec<&&Seen> = told
        .iter()
        .filter(|seen| matches!(seen.patch, Patch::Gray(_)))
        .collect();
    if grays.len() < LEAST {
        return None;
    }
    // The card's grays are not quite gray, so at first every channel sees
    // their brightness, and then what the mix says it saw.
    let mut lights: Vec<[f64; 3]> = grays.iter().map(|gray| [gray.known[1]; 3]).collect();
    let mut scanner = through(&told, &grays, &lights)?;
    for _ in 0..REDRAWN {
        let unmixed = inverted(&scanner.matrix);
        for (lights, gray) in lights.iter_mut().zip(&grays) {
            *lights = applied(&unmixed, gray.known);
        }
        scanner = through(&told, &grays, &lights)?;
    }
    Some(scanner)
}

/// The scanner whose channels saw `lights` in the grays.
fn through(told: &[&Seen], grays: &[&&Seen], lights: &[[f64; 3]]) -> Option<Scanner> {
    let mut scanner = Scanner {
        curves: array::from_fn(|channel| {
            Curve::through(
                grays
                    .iter()
                    .zip(lights)
                    .map(|(gray, lights)| (gray.sent[channel], lights[channel]))
                    .collect(),
            )
        }),
        matrix: SRGB,
    };
    let colors: Vec<([f64; 3], [f64; 3])> = told
        .iter()
        .map(|seen| (scanner.lights(seen.sent), seen.known))
        .collect();
    scanner.matrix = mix(&colors)?;
    Some(scanner)
}

/// The matrix that takes each light to its color with the least difference in
/// looks: Gauss and Newton's way, from the one that is nearest in XYZ.
fn mix(colors: &[([f64; 3], [f64; 3])]) -> Option<Matrix> {
    let mut matrix = nearest(colors)?;
    for _ in 0..ROUNDS {
        // How the squares of the differences change with each of its numbers.
        let mut squares = [[0.0; 9]; 9];
        let mut slopes = [0.0; 9];
        for (lights, known) in colors {
            let made = applied(&matrix, *lights);
            let known = lab(*known);
            let now = lab(made);
            let missing: Lab = array::from_fn(|at| known[at] - now[at]);
            let by: [Lab; 9] = array::from_fn(|number| {
                let (row, column) = (number / 3, number % 3);
                let step = 1e-5;
                let mut moved = made;
                moved[row] += step * lights[column];
                let moved = lab(moved);
                array::from_fn(|at| (moved[at] - now[at]) / step)
            });
            for (row, (squares, slope)) in squares.iter_mut().zip(&mut slopes).enumerate() {
                for (column, square) in squares.iter_mut().enumerate() {
                    *square += (0..3).map(|at| by[row][at] * by[column][at]).sum::<f64>();
                }
                *slope += (0..3).map(|at| by[row][at] * missing[at]).sum::<f64>();
            }
        }
        let change = solved(squares, slopes)?;
        for (number, change) in change.into_iter().enumerate() {
            matrix[number / 3][number % 3] += change;
        }
    }
    Some(matrix)
}

/// The matrix with the least difference in XYZ, dark colors counting as much
/// as light ones.
fn nearest(colors: &[([f64; 3], [f64; 3])]) -> Option<Matrix> {
    let mut rows = [[0.0; 3]; 3];
    for (row, numbers) in rows.iter_mut().enumerate() {
        let mut squares = [[0.0; 3]; 3];
        let mut sums = [0.0; 3];
        for (lights, known) in colors {
            let weight = (known[1] + 0.01).powi(-2);
            for at in 0..3 {
                for other in 0..3 {
                    squares[at][other] += weight * lights[at] * lights[other];
                }
                sums[at] += weight * lights[at] * known[row];
            }
        }
        *numbers = solved(squares, sums)?;
    }
    Some(rows)
}

/// The numbers that `rows` times gives `sums`, by elimination. `None` when
/// more than one set does, as for a scan with two channels the same.
fn solved<const N: usize>(mut rows: [[f64; N]; N], mut sums: [f64; N]) -> Option<[f64; N]> {
    let largest = rows
        .iter()
        .flatten()
        .fold(0.0, |most: f64, n| most.max(n.abs()));
    for at in 0..N {
        let pivot = (at..N).max_by(|a, b| rows[*a][at].abs().total_cmp(&rows[*b][at].abs()))?;
        rows.swap(at, pivot);
        sums.swap(at, pivot);
        if rows[at][at].abs() <= largest * 1e-12 {
            return None;
        }
        for row in at + 1..N {
            let share = rows[row][at] / rows[at][at];
            for column in at..N {
                rows[row][column] -= share * rows[at][column];
            }
            sums[row] -= share * sums[at];
        }
    }
    for at in (0..N).rev() {
        let rest: f64 = (at + 1..N)
            .map(|column| rows[at][column] * sums[column])
            .sum();
        sums[at] = (sums[at] - rest) / rows[at][at];
    }
    Some(sums)
}
