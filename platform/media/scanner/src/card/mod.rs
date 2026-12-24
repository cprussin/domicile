//! Color cards: an IT8 card's colors are known, so a scan of one tells what
//! the scanner does to colors, and makes the profile that puts them right.

mod difference;
mod fit;
mod place;
mod reference;

use std::collections::HashMap;

use thiserror::Error;

use crate::icc::{sampled, text, written, xyz};
use crate::matrix::{applied, inverted, multiplied, Matrix, SRGB, WHITE};
use crate::picture::Picture;
use crate::srgb::{light, sample_of};
use crate::wire::{CardColor, CardDifference, Spot, Trouble};

use difference::{difference, lab};
use fit::{fitted, Scanner};

pub use place::found;
pub use reference::known_colors;

/// The columns of colors, and the rows, `A` to `L`.
const COLUMNS: usize = 22;
const ROWS: usize = 12;
/// The grays, white first, in a strip under the colors.
const GRAYS: usize = 24;

/// How much of a color's side is measured, from its middle out.
const MEASURED: f64 = 0.5;
/// A sample this bright may have been brighter still.
const CLIPPED: f64 = 0.998;
/// How many values a profile's curve holds.
const CURVE: u32 = 4096;

/// One color of the card.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum Patch {
    /// By row and column, from 0.
    Color(usize, usize),
    Gray(usize),
}

/// What the card's maker measured: each color in XYZ, white being 1.
pub type Known = HashMap<Patch, [f64; 3]>;

#[derive(Debug, Error)]
pub enum BadCard {
    #[error("the card's data file could not be opened: {0}")]
    File(#[from] std::io::Error),
    #[error("the file does not list an IT8 card's colors")]
    NoColors,
    #[error("the scan does not show the card's colors where the corners put them")]
    Unlike,
    #[error("the scan is so bright that the card's light colors are all white")]
    TooBright,
    #[error("the scan has no colors")]
    Gray,
}

impl BadCard {
    pub fn trouble(&self) -> Trouble {
        match self {
            Self::NoColors => Trouble::NotACardFile,
            Self::Unlike => Trouble::CardAmiss,
            Self::TooBright => Trouble::CardTooBright,
            Self::File(_) | Self::Gray => Trouble::Other,
        }
    }
}

/// What a scanned card came to.
pub struct Measured {
    scanner: Scanner,
    pub colors: Vec<CardColor>,
    pub before: CardDifference,
    pub after: CardDifference,
}

impl Measured {
    /// The scanner's ICC profile. The brightest it sends is white, so nothing it
    /// tells apart is lost.
    pub fn profile(&self, name: &str) -> Vec<u8> {
        let scanner = &self.scanner;
        let full = scanner.curves.each_ref().map(|curve| curve.light(1.0));
        let brightest = scanner.color([1.0; 3])[1];
        let columns: Matrix = multiplied(
            &scanner.matrix,
            &std::array::from_fn(|row| {
                std::array::from_fn(|column| {
                    if row == column {
                        full[row] / brightest
                    } else {
                        0.0
                    }
                })
            }),
        );
        let mut tags: Vec<(&[u8; 4], Vec<u8>)> = vec![
            (b"desc", text(name)),
            (b"cprt", text("No copyright, use freely")),
            (b"wtpt", xyz(WHITE)),
        ];
        for (index, tag) in [b"rXYZ", b"gXYZ", b"bXYZ"].into_iter().enumerate() {
            tags.push((tag, xyz(columns.map(|row| row[index]))));
        }
        for (index, tag) in [b"rTRC", b"gTRC", b"bTRC"].into_iter().enumerate() {
            let values: Vec<f64> = (0..CURVE)
                .map(|at| {
                    scanner.curves[index].light(f64::from(at) / f64::from(CURVE - 1)) / full[index]
                })
                .collect();
            tags.push((tag, sampled(&values)));
        }
        written(b"scnr", b"RGB ", &tags)
    }
}

/// Measures the card on `page`, whose colors are `known`. `corners` go round
/// its frame, gray strip included, clockwise from the corner by `A1`.
pub fn measured(page: &Picture, known: &Known, corners: &[Spot; 4]) -> Result<Measured, BadCard> {
    if page.is_gray() {
        return Err(BadCard::Gray);
    }
    // In the card's order, so its colors come out in it too.
    let seen: Vec<Seen> = patches()
        .filter_map(|patch| {
            known.get(&patch).map(|known| Seen {
                patch,
                known: *known,
                sent: place::mean(page, corners, patch),
            })
        })
        .collect();
    let alike = place::likeness(page, known, corners);
    let scanner = match fitted(&seen) {
        Some(scanner) if alike >= place::LIKE => scanner,
        // White where the card has light colors, and like it otherwise.
        None if alike >= place::LIKE / 2.0 => return Err(BadCard::TooBright),
        _ => return Err(BadCard::Unlike),
    };
    let white = seen
        .iter()
        .find(|seen| seen.patch == Patch::Gray(0))
        .ok_or(BadCard::NoColors)?;
    // What sRGB makes of the scan is as bright as the card at its white, so
    // only its colors count.
    let shown = as_srgb(white.sent);
    let bright = white.known[1] / shown[1];
    let compared: Vec<Compared> = seen
        .iter()
        .map(|seen| Compared {
            patch: seen.patch,
            known: seen.known,
            before: as_srgb(seen.sent).map(|value| value * bright),
            after: scanner.color(seen.sent),
        })
        .collect();
    Ok(Measured {
        before: differences(&compared, |color| color.before),
        after: differences(&compared, |color| color.after),
        colors: compared.iter().map(Compared::shown).collect(),
        scanner,
    })
}

/// A color of the card, and what the scanner sent for it, from 0 to 1.
struct Seen {
    patch: Patch,
    known: [f64; 3],
    sent: [f64; 3],
}

/// A color of the card in XYZ, and what the scan makes of it.
struct Compared {
    patch: Patch,
    known: [f64; 3],
    before: [f64; 3],
    after: [f64; 3],
}

impl Compared {
    fn shown(&self) -> CardColor {
        let into = inverted(&SRGB);
        let shown = |color| {
            let [red, green, blue] =
                applied(&into, color).map(|light| sample_of(light.max(0.0)) >> 8);
            format!("#{red:02x}{green:02x}{blue:02x}")
        };
        CardColor {
            row: match self.patch {
                Patch::Color(row, _) => Some(row as u32),
                Patch::Gray(_) => None,
            },
            column: match self.patch {
                Patch::Color(_, column) | Patch::Gray(column) => column as u32,
            },
            known: shown(self.known),
            before: shown(self.before),
            after: shown(self.after),
        }
    }
}

fn differences(compared: &[Compared], scanned: impl Fn(&Compared) -> [f64; 3]) -> CardDifference {
    let all: Vec<f64> = compared
        .iter()
        .map(|color| difference(lab(color.known), lab(scanned(color))))
        .collect();
    CardDifference {
        usual: all.iter().sum::<f64>() / all.len() as f64,
        largest: all.iter().copied().fold(0.0, f64::max),
    }
}

/// Every color of the card, by rows, then its grays.
fn patches() -> impl Iterator<Item = Patch> {
    (0..ROWS)
        .flat_map(|row| (0..COLUMNS).map(move |column| Patch::Color(row, column)))
        .chain((0..GRAYS).map(Patch::Gray))
}

/// The XYZ of samples from 0 to 1, read as sRGB.
fn as_srgb(sent: [f64; 3]) -> [f64; 3] {
    applied(&SRGB, sent.map(|value| light((value * 65_535.0) as u16)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::srgb::curved;

    /// About the colors of a real card: a hue for each row, darker to lighter
    /// and duller to brighter along it, then its inks alone.
    fn color_of(patch: Patch) -> [f64; 3] {
        let lit = |light: f64, chroma: f64, hue: f64| {
            let [l, a, b] = [
                light,
                chroma * hue.to_radians().cos(),
                chroma * hue.to_radians().sin(),
            ];
            let y = (l + 16.0) / 116.0;
            let shares = [y + a / 500.0, y, y - b / 200.0].map(|root| root.powi(3));
            std::array::from_fn(|at| shares[at] * WHITE[at])
        };
        match patch {
            Patch::Gray(at) => lit(92.0 - at as f64 * 3.7, 1.0, 100.0),
            Patch::Color(row, column) if column < 12 => lit(
                [25.0, 50.0, 72.0][column / 4],
                4.0 + 9.0 * (column % 4) as f64,
                15.0 + 30.0 * row as f64,
            ),
            Patch::Color(row, column) => lit(
                88.0 - 5.0 * row as f64,
                4.0 * row as f64,
                51.0 * column as f64,
            ),
        }
    }

    fn card() -> Known {
        patches().map(|patch| (patch, color_of(patch))).collect()
    }

    /// A glass with the card on it, `wide` pixels across and turned by `degrees`
    /// about `middle`, as a scanner sends it that turns light into samples with
    /// `sent`.
    fn glass(
        size: (usize, usize),
        middle: (f64, f64),
        wide: f64,
        degrees: f64,
        sent: impl Fn([f64; 3]) -> [f64; 3] + Sync,
    ) -> Picture {
        let known = card();
        let (sin, cos) = degrees.to_radians().sin_cos();
        let shown = |color| sent(color).map(|value| (value * 255.0).round() as u8);
        let (lid, bed) = (
            shown(WHITE.map(|part| part * 0.86)),
            shown(WHITE.map(|part| part * 0.2)),
        );
        let colors: HashMap<Patch, [u8; 3]> = known
            .iter()
            .map(|(patch, color)| (*patch, shown(*color)))
            .collect();
        Picture::drawn(size.0, size.1, |x, y| {
            let (x, y) = (x as f64 + 0.5 - middle.0, y as f64 + 0.5 - middle.1);
            // In colors of the card, from its frame's first corner.
            let across = (x * cos + y * sin) / wide * 24.0 + 12.0;
            let down = (y * cos - x * sin) / wide * 24.0 + 8.0;
            if !(0.0..24.0).contains(&across) || !(0.0..16.0).contains(&down) {
                lid
            } else if down >= 14.0 {
                colors[&Patch::Gray(across as usize)]
            } else {
                let (column, row) = (across - 1.04, down - 1.04);
                if (0.0..22.0).contains(&column) && (0.0..12.0).contains(&row) {
                    colors[&Patch::Color(row as usize, column as usize)]
                } else {
                    bed
                }
            }
        })
    }

    /// A scanner with its own gamma whose red sees some green, and so on.
    fn dull(color: [f64; 3]) -> [f64; 3] {
        let lights = applied(&inverted(&MIXED), color);
        let gammas = [1.0 / 1.9, 1.0 / 2.0, 1.0 / 2.3];
        std::array::from_fn(|at| (0.9 * lights[at].max(0.0) + 0.004).powf(gammas[at]))
    }

    const MIXED: Matrix = [[0.55, 0.28, 0.13], [0.29, 0.66, 0.05], [0.02, 0.12, 0.69]];

    fn corners(size: (f64, f64), middle: (f64, f64), wide: f64, degrees: f64) -> [Spot; 4] {
        let (sin, cos) = degrees.to_radians().sin_cos();
        let (x, y) = (wide / 2.0, wide / 3.0);
        [(-x, -y), (x, -y), (x, y), (-x, y)].map(|(x, y)| Spot {
            x: (middle.0 + x * cos - y * sin) / size.0,
            y: (middle.1 + x * sin + y * cos) / size.1,
        })
    }

    #[test]
    fn a_card_is_found_however_it_lies() {
        let known = card();
        for (wide, degrees) in [(300.0, 0.0), (360.0, 91.5), (550.0, -4.0)] {
            let page = glass((600, 800), (310.0, 380.0), wide, degrees, dull);
            let found = found(&page, &known).expect("a card");
            let expected = corners((600.0, 800.0), (310.0, 380.0), wide, degrees);
            for (found, expected) in found.iter().zip(expected) {
                let off = ((found.x - expected.x) * 600.0).hypot((found.y - expected.y) * 800.0);
                // Well inside a color, which is a twenty-fourth across.
                assert!(off < wide / 24.0 * 0.2, "{off} pixels at {degrees}°");
            }
        }
    }

    #[test]
    fn a_page_without_a_card_has_none() {
        let known = card();
        let letter = Picture::drawn(300, 400, |x, y| {
            if y % 12 < 5 && (x * 7 + y * 3) % 11 < 6 {
                [30; 3]
            } else {
                [240; 3]
            }
        });
        assert!(found(&letter, &known).is_none());
        assert!(found(&Picture::drawn_gray(30, 40, |_, _| 200), &known).is_none());
    }

    #[test]
    fn a_profile_puts_the_scanners_colors_right() {
        let known = card();
        let (size, middle) = ((900, 700), (450.0, 340.0));
        let page = glass(size, middle, 720.0, 1.0, dull);
        let corners = corners((900.0, 700.0), middle, 720.0, 1.0);
        let measured = measured(&page, &known, &corners).expect("a card");
        assert_eq!(measured.colors.len(), 288);
        assert!(measured.before.usual > 4.0, "{:?}", measured.before);
        assert!(measured.after.usual < 0.5, "{:?}", measured.after);
        assert!(measured.after.largest < 4.0, "{:?}", measured.after);
        let color = &measured.colors[0];
        assert_eq!((color.row, color.column), (Some(0), 0));
        let first = [&color.known, &color.before, &color.after].map(|shown| {
            let value = u32::from_str_radix(&shown[1..], 16).expect("six digits");
            lab(applied(
                &SRGB,
                [16, 8, 0].map(|at| light(((value >> at) & 0xff) as u16 * 257)),
            ))
        });
        assert!(difference(first[0], first[2]) < 1.0, "{color:?}");
        assert!(difference(first[0], first[1]) > 2.0, "{color:?}");

        // The profile itself says the same, and white paper stays below white.
        let profile = moxcms::ColorProfile::new_from_slice(&measured.profile("Mine, für mich"))
            .expect("a profile");
        let scanned = dull(color_of(Patch::Gray(0))).map(|v| (v * 65_535.0) as u16);
        let mut shown = [0; 3];
        profile
            .create_transform_16bit(
                moxcms::Layout::Rgb,
                &moxcms::ColorProfile::new_srgb(),
                moxcms::Layout::Rgb,
                moxcms::TransformOptions::default(),
            )
            .expect("a scanner's profile")
            .transform(&scanned, &mut shown)
            .expect("a pixel");
        let brightest = measured.scanner.color([1.0; 3])[1];
        let white = applied(&inverted(&SRGB), color_of(Patch::Gray(0)));
        for (shown, light) in shown.iter().zip(white) {
            let expected = curved(light / brightest);
            assert!((f64::from(*shown) / 65_535.0 - expected).abs() < 0.01);
            assert!(*shown < u16::MAX);
        }
    }

    #[test]
    fn a_card_that_is_not_where_the_corners_are_is_refused() {
        let known = card();
        let page = glass((600, 450), (300.0, 220.0), 480.0, 0.0, dull);
        let amiss = corners((600.0, 450.0), (340.0, 260.0), 400.0, 0.0);
        assert!(matches!(
            measured(&page, &known, &amiss),
            Err(BadCard::Unlike)
        ));
    }

    #[test]
    fn a_scan_with_its_light_colors_lost_is_refused() {
        let known = card();
        let middle = (300.0, 220.0);
        let page = glass((600, 450), middle, 480.0, 0.0, |color| {
            dull(color).map(|value| (value * 1.9).min(1.0))
        });
        let corners = corners((600.0, 450.0), middle, 480.0, 0.0);
        assert!(matches!(
            measured(&page, &known, &corners),
            Err(BadCard::TooBright)
        ));
    }
}
