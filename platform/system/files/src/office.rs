//! The words in Office documents, to search: each is a zip of XML.

use std::borrow::Cow;
use std::fs::File;
use std::io::{BufReader, Read as _};
use std::path::Path;

use zip::ZipArchive;

/// The most XML read from one document. It is mostly tags.
const READ: u64 = 16 * 1024 * 1024;

/// Where a kind of document keeps its words.
struct Format {
    /// The file name endings of the kind.
    endings: &'static [&'static str],
    /// The start of the names of the parts with words in them.
    parts: &'static [&'static str],
    /// The elements that hold words.
    text: &'static [&'static str],
    /// The elements that end a line.
    lines: &'static [&'static str],
}

const FORMATS: [Format; 4] = [
    Format {
        endings: &["docx", "docm", "dotx"],
        parts: &[
            "word/document.xml",
            "word/header",
            "word/footer",
            "word/footnotes.xml",
            "word/endnotes.xml",
            "word/comments.xml",
        ],
        text: &["t"],
        lines: &["p", "br"],
    },
    Format {
        endings: &["xlsx", "xlsm", "xltx"],
        parts: &["xl/sharedStrings.xml", "xl/worksheets/sheet"],
        text: &["t"],
        lines: &["si", "is"],
    },
    Format {
        endings: &["pptx", "pptm", "potx", "ppsx"],
        parts: &["ppt/slides/slide", "ppt/notesSlides/notesSlide"],
        text: &["t"],
        lines: &["p", "br"],
    },
    Format {
        endings: &["odt", "ods", "odp", "ott", "ots", "otp"],
        parts: &["content.xml"],
        text: &["p", "h"],
        lines: &["p", "h", "line-break"],
    },
];

/// The words in the Office document at `path`, a line for each paragraph or
/// cell, or `None` when it is no such document or cannot be read.
pub fn words_in(path: &Path) -> Option<String> {
    let ending = path.extension()?.to_str()?;
    let format = FORMATS.iter().find(|format| {
        format
            .endings
            .iter()
            .any(|its| its.eq_ignore_ascii_case(ending))
    })?;
    let mut zip = ZipArchive::new(BufReader::new(File::open(path).ok()?)).ok()?;
    let parts: Vec<String> = zip
        .file_names()
        .flatten()
        .filter(|name| format.parts.iter().any(|part| name.starts_with(part)))
        .map(Cow::into_owned)
        .collect();
    let mut words = String::new();
    let mut left = READ;
    for part in parts {
        let mut xml = Vec::new();
        // One damaged part leaves the others to read.
        let read = zip
            .by_name(&part)
            .ok()
            .and_then(|part| part.take(left).read_to_end(&mut xml).ok());
        if read.is_some() {
            add_words(&String::from_utf8_lossy(&xml), format, &mut words);
        }
        left = left.saturating_sub(xml.len() as u64);
    }
    Some(words)
}

/// Adds the words of `xml` to `words`.
fn add_words(xml: &str, format: &Format, words: &mut String) {
    let mut rest = xml;
    let mut within = 0_usize;
    while let Some(at) = rest.find('<') {
        if within > 0 {
            add_text(&rest[..at], words);
        }
        let tag = &rest[at..];
        let length = tag_length(tag);
        let (tag, after) = tag.split_at(length);
        rest = after;

        let closing = tag.starts_with("</");
        let alone = tag.ends_with("/>");
        let name = local_name(tag);
        if format.text.contains(&name) && !alone {
            within = if closing {
                within.saturating_sub(1)
            } else {
                within + 1
            };
        }
        if format.lines.contains(&name) && (closing || alone) {
            words.push('\n');
        } else if ["tab", "s"].contains(&name) {
            words.push(' ');
        }
    }
}

/// How long the tag that `xml` starts with is: to the end when it has none.
fn tag_length(xml: &str) -> usize {
    if xml.starts_with("<!--") {
        return xml.find("-->").map_or(xml.len(), |at| at + 3);
    }
    let mut quote = None;
    for (at, letter) in xml.char_indices() {
        match (quote, letter) {
            (None, '>') => return at + 1,
            (None, '"' | '\'') => quote = Some(letter),
            (Some(open), _) if open == letter => quote = None,
            _ => {}
        }
    }
    xml.len()
}

/// The name of `tag` without its namespace: `t` for `<w:t xml:space="…">`.
fn local_name(tag: &str) -> &str {
    let name = tag
        .trim_start_matches(['<', '/'])
        .split(|letter: char| letter.is_whitespace() || ['/', '>'].contains(&letter))
        .next()
        .unwrap_or_default();
    name.rsplit_once(':').map_or(name, |(_, local)| local)
}

/// Adds `text`, with what its `&…;` stand for, to `words`.
fn add_text(text: &str, words: &mut String) {
    let mut pieces = text.split('&');
    words.extend(pieces.next());
    for piece in pieces {
        match piece
            .split_once(';')
            .and_then(|(name, after)| Some((letter_of(name)?, after)))
        {
            Some((letter, after)) => {
                words.push(letter);
                words.push_str(after);
            }
            None => {
                words.push('&');
                words.push_str(piece);
            }
        }
    }
}

/// The letter `&name;` stands for.
fn letter_of(name: &str) -> Option<char> {
    match name {
        "amp" => Some('&'),
        "lt" => Some('<'),
        "gt" => Some('>'),
        "quot" => Some('"'),
        "apos" => Some('\''),
        _ => {
            let number = name.strip_prefix('#')?;
            let code = match number.strip_prefix('x') {
                Some(hex) => u32::from_str_radix(hex, 16),
                None => number.parse(),
            };
            char::from_u32(code.ok()?)
        }
    }
}

#[cfg(test)]
mod tests {
    use std::io::Write as _;

    use tempfile::tempdir;
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    use super::*;

    /// The words in a document called `name` made of `parts`.
    fn words(name: &str, parts: &[(&str, &str)]) -> Option<String> {
        let folder = tempdir().expect("a folder");
        let path = folder.path().join(name);
        let mut zip = ZipWriter::new(File::create(&path).expect("a file"));
        for (part, xml) in parts {
            zip.start_file(*part, SimpleFileOptions::DEFAULT)
                .expect("a part");
            zip.write_all(xml.as_bytes()).expect("its XML");
        }
        zip.finish().expect("a zip");
        words_in(&path)
    }

    #[test]
    fn a_word_document_has_a_line_for_each_paragraph() {
        let document = r#"<?xml version="1.0"?><w:document><w:body>
            <w:p><w:pPr><w:pStyle w:val="a>b"/></w:pPr><w:r><w:t>The rent</w:t></w:r><w:r><w:tab/>
              <w:t xml:space="preserve"> is &#x64;ue &amp; late</w:t></w:r></w:p>
            <w:p><w:r><w:t/><w:instrText>PAGE</w:instrText><w:t>Caf&#233;</w:t></w:r></w:p>
            </w:body></w:document>"#;
        let parts = [
            ("word/styles.xml", "<w:t>Heading</w:t>"),
            ("word/document.xml", document),
            ("word/footnotes.xml", "<w:p><w:t>A note</w:t></w:p>"),
        ];
        assert_eq!(
            words("lease.DOCX", &parts).expect("a document"),
            "The rent  is due & late\nCafé\nA note\n"
        );
    }

    #[test]
    fn a_spreadsheet_has_a_line_for_each_cell_of_words() {
        let strings = "<sst><si><t>Rent</t></si><si><r><t>Due </t></r><r><t>now</t></r></si></sst>";
        let sheet = "<row><c><v>0</v></c><c><is><t>Inline</t></is></c></row>";
        let parts = [
            ("xl/sharedStrings.xml", strings),
            ("xl/worksheets/sheet1.xml", sheet),
        ];
        assert_eq!(
            words("costs.xlsx", &parts).expect("a document"),
            "Rent\nDue now\nInline\n"
        );
    }

    #[test]
    fn slides_and_their_notes_have_words() {
        let parts = [
            ("ppt/slides/slide1.xml", "<a:p><a:t>Welcome</a:t></a:p>"),
            ("ppt/slides/_rels/slide1.xml.rels", "<a:t>x</a:t>"),
            (
                "ppt/notesSlides/notesSlide1.xml",
                "<a:p><a:t>Smile</a:t></a:p>",
            ),
        ];
        assert_eq!(
            words("talk.pptx", &parts).expect("a document"),
            "Welcome\nSmile\n"
        );
    }

    #[test]
    fn an_open_document_has_its_paragraphs_and_headings() {
        let content = "<office:body><text:h>Plan</text:h><!-- <text:p>no</text:p> -->\
            <text:p>Go <text:span>far</text:span><text:s/>away<text:line-break/>soon</text:p>\
            </office:body>";
        assert_eq!(
            words("plan.odt", &[("content.xml", content)]).expect("a document"),
            "Plan\nGo far away\nsoon\n"
        );
    }

    #[test]
    fn what_is_no_document_or_cut_short_is_no_trouble() {
        let folder = tempdir().expect("a folder");
        let path = folder.path().join("a.docx");
        std::fs::write(&path, "no zip").expect("a file");
        assert_eq!(words_in(&path), None);
        assert_eq!(
            words("a.zip", &[("word/document.xml", "<w:t>a</w:t>")]),
            None
        );
        assert_eq!(
            words(
                "a.docx",
                &[("word/document.xml", "<w:t>a &x; & b</w:t><w:t x=\"")]
            )
            .expect("a document"),
            "a &x; & b"
        );
    }

    #[test]
    fn a_huge_document_is_read_in_part() {
        let text = "a".repeat(READ as usize * 2);
        let words = words(
            "a.odt",
            &[("content.xml", &format!("<text:p>{text} </text:p>"))],
        )
        .expect("a document");
        assert!(words.len() <= READ as usize);
    }
}
