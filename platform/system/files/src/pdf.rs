//! The words in PDFs, to search.
//!
//! A damaged or hostile PDF can take forever, or crash what reads it, so each
//! is read by a process of its own with little time and memory.

use std::fs::File;
use std::io::{self, Read, Write};
use std::process::{Command, Stdio};

use hayro_interpret::font::{Glyph, GlyphRun};
use hayro_interpret::hayro_cmap::BfString;
use hayro_interpret::hayro_syntax::Pdf;
use hayro_interpret::kurbo::{Affine, BezPath, Point, Rect, Vec2};
use hayro_interpret::{
    interpret_page, BlendMode, ClipPath, Context, Device, DrawMode, DrawProps, Image,
    ImageDrawProps, InterpreterCache, InterpreterSettings, SoftMask,
};
use rustix::process::{setrlimit, Resource, Rlimit};

/// The argument that has `domicile-files` run [`print_words`].
pub const PDF_WORDS: &str = "--pdf-words";

/// The largest PDF read, in bytes.
const READ: u64 = 128 * 1024 * 1024;

/// The most words kept of one, in bytes.
const KEPT: usize = 4 * 1024 * 1024;

/// The most memory a PDF's process has, in bytes.
const MEMORY: u64 = 1024 * 1024 * 1024;

/// How long a PDF's process may work, in seconds.
const SECONDS: u64 = 10;

/// The units of a glyph's own space in its font's size.
const EM: f64 = 1000.0;

/// The words in the PDF `file` holds, read by a process of its own, or
/// `None` when it cannot be read.
pub fn words_apart(file: File) -> Option<String> {
    if file.metadata().ok()?.len() > READ {
        return None;
    }
    // This program, even once an update has replaced it.
    let read = Command::new("/proc/self/exe")
        .arg(PDF_WORDS)
        .env_clear()
        .stdin(file)
        .stderr(Stdio::null())
        .output()
        .ok()?;
    read.status
        .success()
        .then(|| String::from_utf8_lossy(&read.stdout).into_owned())
}

/// Prints the words of the PDF on `input`. The kernel ends this process when
/// that takes too long.
pub fn print_words(input: &mut impl Read, output: &mut impl Write) -> io::Result<()> {
    for (resource, most) in [
        (Resource::As, MEMORY),
        (Resource::Core, 0),
        (Resource::Cpu, SECONDS),
    ] {
        setrlimit(
            resource,
            Rlimit {
                current: Some(most),
                maximum: Some(most),
            },
        )?;
    }
    let mut bytes = Vec::new();
    input.take(READ).read_to_end(&mut bytes)?;
    let words =
        words_in(bytes).ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "no PDF"))?;
    output.write_all(words.as_bytes())
}

/// The words in the PDF `bytes`, a line for each of its own, or `None` when
/// it is damaged or needs a password.
fn words_in(bytes: Vec<u8>) -> Option<String> {
    let pdf = Pdf::new(bytes).ok()?;
    let cache = InterpreterCache::new();
    let mut words = Words::default();
    for page in pdf.pages().iter() {
        if words.text.len() >= KEPT {
            break;
        }
        // Where the page is drawn, and how large, moves no word.
        let mut context = Context::new(
            Affine::IDENTITY,
            Rect::new(0.0, 0.0, 1.0, 1.0),
            &cache,
            pdf.xref(),
            InterpreterSettings::default(),
        );
        interpret_page(page, &mut context, &mut words);
        words.end_line();
    }
    Some(words.text)
}

/// Collects the words a page draws, seen or not: a scan has its words unseen
/// over its picture.
#[derive(Default)]
struct Words {
    text: String,
    /// Where the last glyph ended.
    ended: Option<Point>,
}

impl Words {
    fn end_line(&mut self) {
        if !self.text.is_empty() && !self.text.ends_with('\n') {
            self.text.push('\n');
        }
        self.ended = None;
    }

    /// Adds `glyph`, drawn by `transform`, after the space or line that where
    /// it starts means. PDFs often have neither of their own.
    fn add(&mut self, glyph: &Glyph<'_>, transform: Affine) {
        let start = transform * Point::ZERO;
        let em = transform * Point::new(EM, 0.0) - start;
        if let Some(ended) = self.ended {
            let (along, across) = apart(start - ended, em);
            if across.abs() > 0.5 || along < -1.0 {
                self.end_line();
            } else if along > 0.15 && !self.text.ends_with(char::is_whitespace) {
                self.text.push(' ');
            }
        }
        match glyph.as_unicode() {
            Some(BfString::Char(letter)) => match ligature(letter) {
                Some(letters) => self.text.push_str(letters),
                None => self.text.push(letter),
            },
            Some(BfString::String(letters)) => self.text.push_str(&letters),
            None => {}
        }
        let width = match glyph {
            Glyph::Outline(glyph) => glyph.advance_width(),
            Glyph::Type3(glyph) => glyph.advance_width(),
        };
        self.ended = Some(start + em * f64::from(width.unwrap_or_default()) / EM);
    }
}

/// How far `gap` goes along and across a line of text whose size and
/// direction are `em`, in ems.
fn apart(gap: Vec2, em: Vec2) -> (f64, f64) {
    let size = em.hypot2().max(f64::MIN_POSITIVE);
    (gap.dot(em) / size, gap.cross(em) / size)
}

/// The letters `letter` joins, as they are typed.
fn ligature(letter: char) -> Option<&'static str> {
    match letter {
        '\u{fb00}' => Some("ff"),
        '\u{fb01}' => Some("fi"),
        '\u{fb02}' => Some("fl"),
        '\u{fb03}' => Some("ffi"),
        '\u{fb04}' => Some("ffl"),
        _ => None,
    }
}

impl Device<'_> for Words {
    fn draw_glyph_run(&mut self, run: &GlyphRun<'_, '_>, props: DrawProps<'_>, _: &DrawMode) {
        for glyph in run.glyphs() {
            if self.text.len() < KEPT {
                self.add(glyph, props.transform * glyph.transform());
            }
        }
    }

    fn draw_path(&mut self, _: &BezPath, _: DrawProps<'_>, _: &DrawMode) {}
    fn push_clip_path(&mut self, _: &ClipPath) {}
    fn push_transparency_group(
        &mut self,
        _: f32,
        _: Option<SoftMask<'_>>,
        _: BlendMode,
        _: bool,
        _: bool,
    ) {
    }
    fn draw_image(&mut self, _: Image<'_, '_>, _: ImageDrawProps<'_>) {}
    fn pop_clip(&mut self) {}
    fn pop_transparency_group(&mut self) {}
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A PDF whose one page draws `content`, in Helvetica as `F`.
    fn pdf(content: &str) -> Vec<u8> {
        let objects = [
            "<</Type/Catalog/Pages 2 0 R>>".to_string(),
            "<</Type/Pages/Kids[3 0 R]/Count 1>>".to_string(),
            "<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R\
             /Resources<</Font<</F 5 0 R>>>>>>"
                .to_string(),
            format!(
                "<</Length {}>>stream\n{content}\nendstream",
                content.len() + 1
            ),
            "<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>".to_string(),
        ];
        let mut file = "%PDF-1.4\n".to_string();
        let mut table = String::new();
        for (at, object) in objects.iter().enumerate() {
            table += &format!("{:010} 00000 n \n", file.len());
            file += &format!("{} 0 obj{object}endobj\n", at + 1);
        }
        let start = file.len();
        file += &format!(
            "xref\n0 6\n0000000000 65535 f \n{table}trailer<</Size 6/Root 1 0 R>>\n\
             startxref\n{start}\n%%EOF"
        );
        file.into_bytes()
    }

    fn words(content: &str) -> String {
        words_in(pdf(content)).expect("a PDF")
    }

    #[test]
    fn each_line_of_a_page_is_a_line() {
        assert_eq!(
            words("BT /F 12 Tf 50 700 Td (The rent) Tj 0 -14 Td (is due) Tj ET"),
            "The rent\nis due\n"
        );
    }

    #[test]
    fn a_gap_is_a_space_and_kerning_is_none() {
        assert_eq!(
            words("BT /F 12 Tf 50 700 Td [(T) 80 (he) -300 (rent)] TJ ET"),
            "The rent\n"
        );
    }

    #[test]
    fn words_turned_or_unseen_are_words() {
        assert_eq!(
            words("BT /F 12 Tf 0 1 -1 0 300 100 Tm (Up the) Tj ( side) Tj ET"),
            "Up the side\n"
        );
        assert_eq!(
            words("BT /F 12 Tf 3 Tr 50 700 Td (Scanned) Tj ET"),
            "Scanned\n"
        );
    }

    #[test]
    fn what_is_no_pdf_has_no_words() {
        assert_eq!(words_in(b"no PDF".to_vec()), None);
    }

    #[test]
    fn joined_letters_come_apart() {
        assert_eq!(ligature('ﬁ'), Some("fi"));
        assert_eq!(ligature('f'), None);
    }
}
