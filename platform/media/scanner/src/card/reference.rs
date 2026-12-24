//! Reads the data file a card's maker measured: CGATS text, one color a line.

use std::path::Path;

use super::{BadCard, Known, Patch, COLUMNS, GRAYS, ROWS};
use crate::matrix::WHITE;

/// The fewest of the card's 264 colors a file must list, besides its grays.
const LEAST: usize = 120;

/// What a color's numbers may be, in XYZ or Lab. Real ones stay well within.
const POSSIBLE: std::ops::RangeInclusive<f64> = -200.0..=200.0;

/// The colors the file at `path` lists.
pub fn known_colors(path: &Path) -> Result<Known, BadCard> {
    // Some makers' names are in older encodings than UTF-8.
    let file = std::fs::read(path)?;
    read(&String::from_utf8_lossy(&file)).ok_or(BadCard::NoColors)
}

fn read(file: &str) -> Option<Known> {
    let columns: Vec<String> = between(file, "BEGIN_DATA_FORMAT", "END_DATA_FORMAT")?
        .split_whitespace()
        .map(str::to_ascii_uppercase)
        .collect();
    let column = |name: &str| columns.iter().position(|column| column == name);
    let three = |names: [&str; 3]| {
        let [x, y, z] = names.map(column);
        Some([x?, y?, z?])
    };
    let name = column("SAMPLE_ID").or_else(|| column("SAMPLEID"))?;
    let xyz = three(["XYZ_X", "XYZ_Y", "XYZ_Z"]);
    let lab = three(["LAB_L", "LAB_A", "LAB_B"]);

    let known: Known = between(file, "BEGIN_DATA", "END_DATA")?
        .lines()
        .filter_map(|line| {
            let values: Vec<&str> = line.split_whitespace().collect();
            let numbers = |[x, y, z]: [usize; 3]| {
                let number = |at: usize| {
                    let number = values.get(at)?.parse::<f64>().ok()?;
                    POSSIBLE.contains(&number).then_some(number)
                };
                Some([number(x)?, number(y)?, number(z)?])
            };
            let patch = patch(values.get(name)?)?;
            let color = match xyz {
                Some(at) => numbers(at)?.map(|value| value / 100.0),
                None => from_lab(numbers(lab?)?),
            };
            Some((patch, color))
        })
        .collect();
    let grays = known.keys().filter(|patch| matches!(patch, Patch::Gray(_)));
    let grays = grays.count();
    (grays == GRAYS && known.len() - grays >= LEAST).then_some(known)
}

/// The lines between the one that is `start` and the one that is `end`.
fn between<'a>(file: &'a str, start: &str, end: &str) -> Option<&'a str> {
    let place = |word: &str| {
        let mut at = 0;
        file.split_inclusive('\n').find_map(|line| {
            let from = at;
            at += line.len();
            (line.trim() == word).then_some((from, at))
        })
    };
    let ((_, from), (to, _)) = (place(start)?, place(end)?);
    file.get(from..to)
}

/// A color by the name a maker gives it: `A1` or `A01`, `GS3` or `GS03`, and
/// `Dmin` and `Dmax` for the ends of the grays.
fn patch(name: &str) -> Option<Patch> {
    let name = name.trim_matches('"').to_ascii_uppercase();
    if name == "DMIN" {
        Some(Patch::Gray(0))
    } else if name == "DMAX" {
        Some(Patch::Gray(GRAYS - 1))
    } else if let Some(gray) = name.strip_prefix("GS") {
        let gray = gray.parse().ok()?;
        (gray < GRAYS).then_some(Patch::Gray(gray))
    } else {
        let row = usize::from(name.bytes().next()?).checked_sub(usize::from(b'A'))?;
        let column = name.get(1..)?.parse::<usize>().ok()?.checked_sub(1)?;
        (row < ROWS && column < COLUMNS).then_some(Patch::Color(row, column))
    }
}

fn from_lab([l, a, b]: [f64; 3]) -> [f64; 3] {
    let y = (l + 16.0) / 116.0;
    let shares = [y + a / 500.0, y, y - b / 200.0].map(|root| {
        if root > 6.0 / 29.0 {
            root.powi(3)
        } else {
            (116.0 * root - 16.0) * 27.0 / 24_389.0
        }
    });
    std::array::from_fn(|at| shares[at] * WHITE[at])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(columns: &str, gray: impl Fn(usize) -> String, values: &str) -> String {
        let mut file = format!("IT8.7/2\nORIGINATOR \"A maker\"\nNUMBER_OF_FIELDS 4\nBEGIN_DATA_FORMAT\n{columns}\nEND_DATA_FORMAT\nNUMBER_OF_SETS 288\nBEGIN_DATA\n");
        for row in 'A'..='L' {
            for column in 1..=22 {
                file += &format!("{row}{column}\t{values}\r\n");
            }
        }
        for at in 0..24 {
            file += &format!("{}  {values}\n", gray(at));
        }
        file + "END_DATA\n"
    }

    #[test]
    fn a_makers_file_is_read() {
        let grays = |at| match at {
            0 => "Dmin".to_owned(),
            23 => "Dmax".to_owned(),
            _ => format!("GS{at}"),
        };
        let known = read(&file("SAMPLE_ID XYZ_X XYZ_Y XYZ_Z", grays, "25.5 30 10.25"))
            .expect("a card's colors");
        assert_eq!(known.len(), 288);
        assert_eq!(known[&Patch::Color(11, 21)], [0.255, 0.3, 0.1025]);
        assert_eq!(known[&Patch::Gray(23)], [0.255, 0.3, 0.1025]);
    }

    #[test]
    fn a_file_may_hold_lab_alone() {
        let known = read(&file(
            "SAMPLE_ID SAMPLE_NAME LAB_L LAB_A LAB_B",
            |at| format!("GS{at:02}"),
            "x 50 0 0",
        ))
        .expect("a card's colors");
        let [x, y, z] = known[&Patch::Color(0, 0)];
        assert!((y - 0.184_186_5).abs() < 1e-6);
        assert!((x / y - WHITE[0]).abs() < 1e-6);
        assert!((z / y - WHITE[2]).abs() < 1e-6);
    }

    #[test]
    fn another_file_is_refused() {
        assert!(read("name,price\nA1,3\n").is_none());
        let no_grays = file(
            "SAMPLE_ID XYZ_X XYZ_Y XYZ_Z",
            |at| format!("X{at}"),
            "25.5 30 10.25",
        );
        assert!(read(&no_grays).is_none());
    }

    #[test]
    fn numbers_no_color_has_are_refused() {
        for odd in ["NaN", "inf", "1e300", "-1e9"] {
            let values = format!("25.5 {odd} 10.25");
            let grays = |at| format!("GS{at}");
            assert!(read(&file("SAMPLE_ID XYZ_X XYZ_Y XYZ_Z", grays, &values)).is_none());
            assert!(read(&file("SAMPLE_ID LAB_L LAB_A LAB_B", grays, &values)).is_none());
        }
    }
}
