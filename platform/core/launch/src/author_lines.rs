//! Names a position in a built shell by the line its author wrote.
//!
//! The engine names a script's position as `domicile://shell/shell.js:8:1234`,
//! in a stack and at the end of a `console` line. In a bundle that says
//! little, so the source map beside the module names it instead:
//! `/home/me/my-desktop/src/App.tsx:12:5`. What has no map stays as it was.

use std::collections::HashMap;
use std::ffi::OsString;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::SystemTime;

use serde::Deserialize;

/// How the address of every shell's own files starts. A `/` follows, or a `-`
/// and the rest of an address of its own.
const SHELLS: &str = "domicile://shell";

/// How many positions are remembered. A map can be megabytes, so it is read
/// once for each position rather than kept.
const REMEMBERED: usize = 256;

/// The positions named so far.
#[derive(Default)]
pub struct AuthorLines {
    named: HashMap<Asked, Option<String>>,
}

/// A position in a file built with the map at `map`, as last written.
#[derive(Clone, PartialEq, Eq, Hash)]
struct Asked {
    map: PathBuf,
    written: SystemTime,
    size: u64,
    at: Position,
}

/// A line and a column, both from 1.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
struct Position {
    line: usize,
    column: i64,
}

impl AuthorLines {
    /// `text` with each position in the files under `root`, the shell's, named
    /// by its author's line.
    pub fn named(&mut self, text: &str, root: &Path) -> String {
        let mut said = String::with_capacity(text.len());
        let mut rest = text;
        while let Some(start) = rest.find(SHELLS) {
            let (before, from) = rest.split_at(start);
            let end = from
                .find(|c: char| c.is_whitespace() || matches!(c, ')' | '"'))
                .unwrap_or(from.len());
            let (address, after) = from.split_at(end);
            said.push_str(before);
            rest = match self.author(address, root) {
                Some(author) => {
                    said.push_str(&author);
                    without_the_built_line(after)
                }
                None => {
                    said.push_str(address);
                    after
                }
            };
        }
        said.push_str(rest);
        said
    }

    /// The author's position for `address`, or `None` for one no map names.
    fn author(&mut self, address: &str, root: &Path) -> Option<String> {
        let (file, at) = position(address)?;
        let map = map_of(file, root)?;
        let built = fs::metadata(&map).ok()?;
        let asked = Asked {
            written: built.modified().ok()?,
            size: built.len(),
            map,
            at,
        };
        if self.named.len() == REMEMBERED {
            self.named.clear();
        }
        self.named
            .entry(asked)
            .or_insert_with_key(|asked| read(&asked.map, asked.at))
            .clone()
    }
}

/// `after`, past the ` (8)` a `console` line ends with: the line in the built
/// file, which would read as one in the author's.
fn without_the_built_line(after: &str) -> &str {
    let line = after
        .strip_prefix(" (")
        .and_then(|line| line.strip_suffix(')'));
    match line {
        Some(line) if line.chars().all(|c| c.is_ascii_digit()) => "",
        _ => after,
    }
}

/// Splits `domicile://shell/shell.js:8:1234` into `shell.js` and its position.
fn position(address: &str) -> Option<(&str, Position)> {
    let (_, file) = address.strip_prefix(SHELLS)?.split_once('/')?;
    let (file, column) = file.rsplit_once(':')?;
    let (file, line) = file.rsplit_once(':')?;
    Some((
        file,
        Position {
            line: line.parse().ok()?,
            column: column.parse().ok()?,
        },
    ))
}

/// The source map of `file`, which is under `root`: a page chooses what its
/// console says, so one that climbs out has none.
fn map_of(file: &str, root: &Path) -> Option<PathBuf> {
    let file = Path::new(file);
    let inside = file
        .components()
        .all(|part| matches!(part, Component::Normal(_)));
    inside.then(|| {
        let mut map = OsString::from(root.join(file));
        map.push(".map");
        PathBuf::from(map)
    })
}

/// What is read of a source map.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SourceMap {
    #[serde(default)]
    source_root: Option<String>,
    sources: Vec<Option<String>>,
    mappings: String,
}

/// The author's position for `at`, by the source map at `path`.
fn read(path: &Path, at: Position) -> Option<String> {
    let map: SourceMap = serde_json::from_slice(&fs::read(path).ok()?).ok()?;
    let from = original(&map.mappings, at)?;
    let source = map.sources.get(from.source)?.as_deref()?;
    let source = match map.source_root.as_deref() {
        None | Some("") => source.to_string(),
        Some(root) => format!("{}/{source}", root.trim_end_matches('/')),
    };
    let file = match source.contains("://") {
        true => source,
        false => tidy(&path.parent()?.join(source)).display().to_string(),
    };
    Some(format!("{file}:{}:{}", from.line, from.column))
}

/// `path` without its `.` and `..`, whether or not it is still there.
fn tidy(path: &Path) -> PathBuf {
    path.components().fold(PathBuf::new(), |mut tidied, part| {
        match part {
            Component::CurDir => {}
            Component::ParentDir => {
                tidied.pop();
            }
            part => tidied.push(part),
        }
        tidied
    })
}

/// A position in the author's files.
struct Original {
    /// Which of the map's `sources`.
    source: usize,
    line: i64,
    column: i64,
}

/// Where the last segment of `mappings` at or before `at`, on its line, came
/// from.
///
/// Lines are split by `;` and segments by `,`. A segment is Base64 VLQ
/// numbers, each the change since the last segment's: the built column, which
/// starts again on each line, then the source, its line and its column.
fn original(mappings: &str, at: Position) -> Option<Original> {
    let (mut source, mut line, mut column) = (0i64, 0i64, 0i64);
    let mut found = None;
    for (index, segments) in mappings.split(';').enumerate().take(at.line) {
        let mut built = 0i64;
        for segment in segments.split(',').filter(|segment| !segment.is_empty()) {
            let numbers = numbers(segment)?;
            built += numbers.first()?;
            let named = match numbers[1..] {
                [a, b, c, ..] => {
                    source += a;
                    line += b;
                    column += c;
                    true
                }
                _ => false,
            };
            if index + 1 == at.line && built < at.column {
                // One number is code the author did not write.
                found = match named {
                    true => Some(Original {
                        source: usize::try_from(source).ok()?,
                        line: line + 1,
                        column: column + 1,
                    }),
                    false => None,
                };
            }
        }
    }
    found
}

/// The numbers of a segment, or `None` when it is not Base64 VLQ: five bits a
/// digit, least first, the sixth set while more follow. The lowest bit of the
/// whole is its sign.
fn numbers(segment: &str) -> Option<Vec<i64>> {
    let mut numbers = Vec::with_capacity(5);
    let (mut value, mut shift) = (0i64, 0);
    for digit in segment.bytes() {
        let digit = i64::from(base64(digit)?);
        // Numbers are 32-bit, so seven digits.
        if shift > 30 {
            return None;
        }
        value |= (digit & 31) << shift;
        shift += 5;
        if digit & 32 == 0 {
            numbers.push(match value & 1 {
                0 => value >> 1,
                _ => -(value >> 1),
            });
            (value, shift) = (0, 0);
        }
    }
    (shift == 0).then_some(numbers)
}

fn base64(digit: u8) -> Option<u8> {
    match digit {
        b'A'..=b'Z' => Some(digit - b'A'),
        b'a'..=b'z' => Some(digit - b'a' + 26),
        b'0'..=b'9' => Some(digit - b'0' + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    }
}
