//! Reads a page's text with Tesseract.

use std::io::{ErrorKind, Write as _};
use std::process::{Command, Stdio};

use thiserror::Error;

use crate::picture::Picture;
use crate::wire::TextRead;

/// The detail Tesseract reads best at. More only slows it.
const READING_DPI: f64 = 300.0;

/// The text on a page.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Text {
    /// From the top down, each in reading order.
    pub lines: Vec<Line>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Line {
    /// The text block it is in, from 0.
    pub block: usize,
    /// In the page's pixels.
    pub top: f64,
    pub height: f64,
    pub words: Vec<Word>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Word {
    pub left: f64,
    pub width: f64,
    pub text: String,
    /// How sure Tesseract is of it, to 100.
    pub sure: f64,
}

#[derive(Debug, Error)]
pub enum BadReading {
    #[error("Tesseract could not be run: {0}")]
    Run(std::io::Error),
    #[error("Tesseract failed: {0}")]
    Failed(String),
    #[error("Tesseract answered with a line that is not a table's: {0}")]
    Unread(String),
}

/// Reads `page` in `language`, by Tesseract's name for it.
pub fn read(page: &Picture, dpi: f64, language: &str) -> Result<(TextRead, Text), BadReading> {
    let (shrunk, input) = pgm(page, dpi);
    let spawned = Command::new("tesseract")
        .args(["stdin", "stdout", "-l", language, "--dpi"])
        .arg(format!("{:.0}", dpi / shrunk as f64))
        .args(["-c", "tessedit_create_tsv=1"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn();
    match spawned {
        Err(why) if why.kind() == ErrorKind::NotFound => Ok((TextRead::NoReader, Text::default())),
        Err(why) => Err(BadReading::Run(why)),
        Ok(mut child) => {
            let mut stdin = child.stdin.take().expect("it is piped");
            // Tesseract stops reading if it fails, and says why on stderr.
            let writing = std::thread::spawn(move || stdin.write_all(&input));
            let output = child.wait_with_output().map_err(BadReading::Run)?;
            let written = writing.join().expect("writing does not panic");
            let said = String::from_utf8_lossy(&output.stderr);
            if output.status.success() {
                written.map_err(BadReading::Run)?;
                let table = String::from_utf8_lossy(&output.stdout);
                Ok((TextRead::Read, parsed(&table, shrunk as f64)?))
            } else if said.contains("Failed loading language") {
                Ok((TextRead::NoLanguage, Text::default()))
            } else {
                Err(BadReading::Failed(said.trim().to_owned()))
            }
        }
    }
}

impl Text {
    /// The first line that reads as words, for a document's name.
    pub fn first_line(&self) -> Option<String> {
        self.lines
            .iter()
            .filter(|line| {
                let sure: f64 = line.words.iter().map(|word| word.sure).sum();
                sure / line.words.len().max(1) as f64 > 60.0
            })
            .map(Line::text)
            .find(|text| text.chars().filter(|c| c.is_alphanumeric()).count() >= 3)
    }

    /// All of it, a line to a line, with a gap between blocks.
    pub fn plain(&self) -> String {
        let mut plain = String::new();
        let mut before = None;
        for line in &self.lines {
            if before.is_some_and(|block| block != line.block) {
                plain.push('\n');
            }
            before = Some(line.block);
            plain.push_str(&line.text());
            plain.push('\n');
        }
        plain
    }
}

impl Line {
    fn text(&self) -> String {
        let words: Vec<&str> = self.words.iter().map(|word| word.text.as_str()).collect();
        words.join(" ")
    }
}

/// The page in gray for Tesseract, and how many of its pixels one there is.
fn pgm(page: &Picture, dpi: f64) -> (usize, Vec<u8>) {
    let shrunk = ((dpi / READING_DPI) as usize).max(1);
    let (width, height) = (page.width() as usize, page.height() as usize);
    let (across, down) = ((width / shrunk).max(1), (height / shrunk).max(1));
    let brightness = page.brightnesses();
    let mut pgm = format!("P5\n{across} {down}\n255\n").into_bytes();
    if shrunk == 1 {
        pgm.extend(brightness);
    } else {
        for y in 0..down {
            for x in 0..across {
                let rows = y * shrunk..((y + 1) * shrunk).min(height);
                let columns = x * shrunk..((x + 1) * shrunk).min(width);
                let count = rows.len() * columns.len();
                let sum: usize = rows
                    .flat_map(|y| &brightness[y * width + columns.start..y * width + columns.end])
                    .map(|value| usize::from(*value))
                    .sum();
                pgm.push(u8::try_from(sum / count).expect("a mean of 8-bit samples"));
            }
        }
    }
    (shrunk, pgm)
}

/// Tesseract's table: a row for each block, paragraph, line and word, with
/// its box.
fn parsed(table: &str, scale: f64) -> Result<Text, BadReading> {
    let mut lines: Vec<Line> = Vec::new();
    for row in table.lines().skip(1) {
        let unread = || BadReading::Unread(row.to_owned());
        let cells: Vec<&str> = row.splitn(12, '\t').collect();
        let number = |at: usize| -> Result<f64, BadReading> {
            cells
                .get(at)
                .and_then(|cell| cell.parse().ok())
                .ok_or_else(unread)
        };
        match cells[0] {
            "4" => lines.push(Line {
                block: number(2)? as usize,
                top: number(7)? * scale,
                height: number(9)? * scale,
                words: Vec::new(),
            }),
            "5" => {
                let text = cells.get(11).ok_or_else(unread)?.trim();
                let word = Word {
                    left: number(6)? * scale,
                    width: number(8)? * scale,
                    text: text.to_owned(),
                    sure: number(10)?,
                };
                if !text.is_empty() {
                    lines.last_mut().ok_or_else(unread)?.words.push(word);
                }
            }
            "1" | "2" | "3" => {}
            _ => return Err(unread()),
        }
    }
    lines.retain(|line| !line.words.is_empty());
    Ok(Text { lines })
}

#[cfg(test)]
mod tests {
    use super::*;

    const TABLE: &str = "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext
1\t1\t0\t0\t0\t0\t0\t0\t600\t400\t-1\t
2\t1\t1\t0\t0\t0\t50\t40\t300\t60\t-1\t
3\t1\t1\t1\t0\t0\t50\t40\t300\t60\t-1\t
4\t1\t1\t1\t1\t0\t50\t40\t10\t30\t-1\t
5\t1\t1\t1\t1\t1\t50\t40\t10\t30\t12.5\t~|
4\t1\t1\t1\t2\t0\t50\t80\t300\t20\t-1\t
5\t1\t1\t1\t2\t1\t50\t80\t100\t20\t96.1\tGas
5\t1\t1\t1\t2\t2\t160\t80\t190\t20\t93.0\tbill
4\t1\t2\t1\t1\t0\t50\t200\t10\t30\t-1\t
5\t1\t2\t1\t1\t1\t50\t200\t10\t30\t95\t
4\t1\t3\t1\t1\t0\t50\t300\t90\t30\t-1\t
5\t1\t3\t1\t1\t1\t50\t300\t90\t30\t91\tDue
";

    #[test]
    fn a_table_reads_into_lines() {
        let text = parsed(TABLE, 2.0).expect("a table");
        assert_eq!(text.lines.len(), 3);
        let bill = &text.lines[1];
        assert_eq!((bill.top, bill.height), (160.0, 40.0));
        assert_eq!((bill.words[1].left, bill.words[1].width), (320.0, 380.0));
        assert_eq!(text.plain(), "~|\nGas bill\n\nDue\n");
        // The speck before it is not a name.
        assert_eq!(text.first_line().as_deref(), Some("Gas bill"));
    }

    #[test]
    fn what_is_not_a_table_is_refused() {
        assert!(matches!(
            parsed("level\nnonsense", 1.0),
            Err(BadReading::Unread(_))
        ));
    }
}
