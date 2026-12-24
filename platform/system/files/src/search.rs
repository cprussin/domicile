//! Searches a folder, and every folder in it, by name and by what is in
//! text files, Office documents and PDFs.

use std::collections::VecDeque;
use std::fs::{self, File};
use std::io::{Read as _, Result};
use std::path::{Path, PathBuf};

use domicile_xdg::shared_mime_info::reads_as_text;

use crate::listing::item;
use crate::office::words_in;
use crate::wire::{Hit, ItemKind, Query};

/// How much of a text file is searched.
const SEARCHED: u64 = 4 * 1024 * 1024;

/// The most characters a hit shows of its line.
const SHOWN: usize = 160;

/// The kernel's own folders, which hold no one's files.
const KERNEL: [&str; 3] = ["/dev", "/proc", "/sys"];

/// Searches `folder` for `query`: every name first, nearest folders first,
/// then what is in files. Hidden items are left out, and links not followed.
///
/// `pdf_words` gives the words in a PDF. `heard` hears each hit, and nothing for each item that is none, and says
/// whether to go on.
pub fn search(
    folder: &Path,
    query: &Query,
    pdf_words: fn(File) -> Option<String>,
    heard: &mut dyn FnMut(Option<Hit>) -> bool,
) -> Result<()> {
    let words = words(&query.text);
    let filtered = !query.endings.is_empty()
        || query.changed_since_ms.is_some()
        || query.larger_than.is_some();
    if words.is_empty() && !filtered {
        return Ok(());
    }

    // The folder itself must list. One in it that does not holds no hit.
    fs::read_dir(folder)?;
    let mut folders = VecDeque::from([folder.to_path_buf()]);
    let mut unnamed = Vec::new();
    while let Some(folder) = folders.pop_front() {
        for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
            let path = entry.path();
            let (Ok(name), Ok(kind)) = (entry.file_name().into_string(), entry.file_type()) else {
                continue;
            };
            if name.starts_with('.') || KERNEL.iter().any(|kernel| path == Path::new(kernel)) {
                continue;
            }
            if kind.is_dir() {
                folders.push_back(path.clone());
            }
            let named = missing(&words, &name).is_empty();
            if !named && kind.is_file() && has_ending(&name, &query.endings) {
                unnamed.push((path.clone(), name.clone()));
            }
            let hit = named.then(|| hit(path, name, query, None)).flatten();
            if !heard(hit) {
                return Ok(());
            }
        }
    }
    for (path, name) in unnamed {
        let line = line_with(&path, &missing(&words, &name), pdf_words);
        let hit = line.and_then(|line| hit(path, name, query, Some(line)));
        if !heard(hit) {
            return Ok(());
        }
    }
    Ok(())
}

/// The words of `text`, in small letters.
fn words(text: &str) -> Vec<String> {
    text.to_lowercase()
        .split_whitespace()
        .map(str::to_string)
        .collect()
}

/// The `words` that are not in `name`.
fn missing<'a>(words: &'a [String], name: &str) -> Vec<&'a str> {
    let name = name.to_lowercase();
    words
        .iter()
        .map(String::as_str)
        .filter(|word| !name.contains(word))
        .collect()
}

/// The hit at `path`, unless `query` narrows it out.
fn hit(path: PathBuf, name: String, query: &Query, line: Option<String>) -> Option<Hit> {
    let item = item(name, &path).ok()?;
    let is_file = item.kind == ItemKind::File;
    let wanted = (query.endings.is_empty() || is_file && has_ending(&item.name, &query.endings))
        && query
            .changed_since_ms
            .is_none_or(|since| item.modified_ms.is_some_and(|at| at > since))
        && query
            .larger_than
            .is_none_or(|bytes| is_file && item.size > bytes);
    wanted.then_some(Hit { path, item, line })
}

/// Whether `name` has one of `endings`, if there are any.
fn has_ending(name: &str, endings: &[String]) -> bool {
    endings.is_empty()
        || name.rsplit_once('.').is_some_and(|(_, its)| {
            endings
                .iter()
                .any(|ending| ending.eq_ignore_ascii_case(its))
        })
}

/// The first line of the file at `path` with one of `words`, when every one
/// is in it.
fn line_with(path: &Path, words: &[&str], pdf_words: fn(File) -> Option<String>) -> Option<String> {
    let text = text_of(path, pdf_words)?;
    let lowered = text.to_lowercase();
    if words.iter().all(|word| lowered.contains(word)) {
        text.lines().find_map(|line| {
            let lowered = line.to_lowercase();
            let at = words.iter().find_map(|word| lowered.find(word))?;
            Some(cut(line, lowered[..at].chars().count()))
        })
    } else {
        None
    }
}

/// The text in the text file, Office document or PDF at `path`.
fn text_of(path: &Path, pdf_words: fn(File) -> Option<String>) -> Option<String> {
    // Reading a file the kernel makes up can wait forever. It has no size.
    if fs::metadata(path).ok()?.len() == 0 {
        None
    } else if reads_as_text(path).ok()? {
        let mut bytes = Vec::new();
        File::open(path)
            .ok()?
            .take(SEARCHED)
            .read_to_end(&mut bytes)
            .ok()?;
        Some(String::from_utf8_lossy(&bytes).into_owned())
    } else if has_ending(path.to_str()?, &["pdf".to_string()]) {
        pdf_words(File::open(path).ok()?)
    } else {
        words_in(path)
    }
}

/// `line` without the space around it, cut to [`SHOWN`] characters around
/// its character `at` when it is longer.
fn cut(line: &str, at: usize) -> String {
    let length = line.chars().count();
    let start = at
        .saturating_sub(SHOWN / 2)
        .min(length.saturating_sub(SHOWN));
    let cut: String = line.chars().skip(start).take(SHOWN).collect();
    cut.trim().to_string()
}

#[cfg(test)]
mod tests {
    use std::fs::{create_dir_all, write};
    use std::io::Write as _;
    use std::os::unix::fs::symlink;
    use std::time::{Duration, UNIX_EPOCH};

    use tempfile::{tempdir, TempDir};
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    use super::*;

    fn folder_with(files: &[(&str, &str)]) -> TempDir {
        let folder = tempdir().expect("a folder");
        for (name, text) in files {
            let path = folder.path().join(name);
            create_dir_all(path.parent().expect("a folder")).expect("a folder");
            write(path, text).expect("a file");
        }
        folder
    }

    fn words(text: &str) -> Query {
        Query {
            text: text.into(),
            endings: vec![],
            changed_since_ms: None,
            larger_than: None,
        }
    }

    /// The hits' paths in `folder`, with the line each shows.
    fn hits(folder: &TempDir, query: &Query) -> Vec<(String, Option<String>)> {
        let mut hits = Vec::new();
        search(
            folder.path(),
            query,
            |_| Some("Tea\nPDF coffee".into()),
            &mut |hit| {
                hits.extend(hit.map(|hit| {
                    let path = hit.path.strip_prefix(folder.path()).expect("in the folder");
                    (path.to_str().expect("UTF-8").to_string(), hit.line)
                }));
                true
            },
        )
        .expect("it searches");
        hits
    }

    fn paths(folder: &TempDir, query: &Query) -> Vec<String> {
        let mut paths: Vec<_> = hits(folder, query)
            .into_iter()
            .map(|(path, _)| path)
            .collect();
        paths.sort();
        paths
    }

    #[test]
    fn names_come_first_and_nearest_first_then_what_is_in_files() {
        let folder = folder_with(&[
            ("a.txt", "Bring the Good Coffee\n"),
            ("deep/Coffee.md", ""),
            ("deep/deeper/iced coffee/recipe", ""),
            ("b.txt", "tea"),
        ]);
        assert_eq!(
            hits(&folder, &words("coffee")),
            vec![
                ("deep/Coffee.md".into(), None),
                ("deep/deeper/iced coffee".into(), None),
                ("a.txt".into(), Some("Bring the Good Coffee".into())),
            ]
        );
    }

    #[test]
    fn every_word_is_in_the_name_or_the_text() {
        let folder = folder_with(&[
            ("lease.txt", "x\nThe rent is due\ny"),
            ("lease 2.txt", "no such word"),
            ("rent.txt", "nothing"),
        ]);
        assert_eq!(
            hits(&folder, &words(" lease  RENT ")),
            vec![("lease.txt".into(), Some("The rent is due".into()))]
        );
    }

    #[test]
    fn the_words_in_an_office_document_are_searched() {
        let folder = folder_with(&[("a.odt", "")]);
        let mut zip = ZipWriter::new(File::create(folder.path().join("a.odt")).expect("a file"));
        zip.start_file("content.xml", SimpleFileOptions::DEFAULT)
            .expect("a part");
        zip.write_all(b"<text:p>Tea</text:p><text:p>Good coffee</text:p>")
            .expect("its XML");
        zip.finish().expect("a zip");
        assert_eq!(
            hits(&folder, &words("tea coffee")),
            vec![("a.odt".into(), Some("Tea".into()))]
        );
    }

    #[test]
    fn the_words_in_a_pdf_are_searched() {
        let folder = folder_with(&[("a.PDF", "%PDF-1.7\0"), ("b.bin", "coffee\0")]);
        assert_eq!(
            hits(&folder, &words("coffee")),
            vec![("a.PDF".into(), Some("PDF coffee".into()))]
        );
    }

    #[test]
    fn a_long_line_is_cut_around_the_word() {
        let long = format!("{} coffee {}", "é".repeat(500), "ü".repeat(500));
        let folder = folder_with(&[("a", &long)]);
        let line = hits(&folder, &words("coffee"))[0]
            .1
            .clone()
            .expect("a line");
        assert_eq!(line.chars().count(), SHOWN);
        assert!(line.contains(" coffee "));
    }

    #[test]
    fn hidden_items_links_and_files_that_are_no_text_are_passed_over() {
        let folder = folder_with(&[
            (".cache/coffee", ""),
            (".coffee", ""),
            ("bytes", "coffee\0"),
            ("shelf/coffee", ""),
        ]);
        symlink("shelf", folder.path().join("link")).expect("a link");
        assert_eq!(paths(&folder, &words("coffee")), ["shelf/coffee"]);
    }

    #[test]
    fn filters_narrow_the_words_or_stand_alone() {
        let folder = folder_with(&[
            ("a.JPG", "12345"),
            ("b.jpg", "1"),
            ("c.txt", "12345"),
            ("d.jpg/inside", "12345"),
        ]);
        let old = UNIX_EPOCH + Duration::from_secs(10);
        File::options()
            .write(true)
            .open(folder.path().join("b.jpg"))
            .and_then(|file| file.set_modified(old))
            .expect("a date");
        let pictures = Query {
            endings: vec!["jpg".into()],
            ..words("")
        };
        assert_eq!(paths(&folder, &pictures), ["a.JPG", "b.jpg"]);
        assert_eq!(
            paths(
                &folder,
                &Query {
                    text: "b".into(),
                    ..pictures.clone()
                }
            ),
            ["b.jpg"]
        );
        let large = Query {
            larger_than: Some(4),
            ..words("")
        };
        assert_eq!(paths(&folder, &large), ["a.JPG", "c.txt", "d.jpg/inside"]);
        let new = Query {
            changed_since_ms: Some(20_000),
            ..pictures
        };
        assert_eq!(paths(&folder, &new), ["a.JPG"]);
    }

    /// More than a process can have open at once.
    #[test]
    fn a_folder_of_many_folders_is_searched_whole() {
        let folder = tempdir().expect("a folder");
        for at in 0..1500 {
            create_dir_all(folder.path().join(format!("{at}/coffee"))).expect("a folder");
        }
        assert_eq!(paths(&folder, &words("coffee")).len(), 1500);
    }

    #[test]
    fn nothing_asked_finds_nothing() {
        assert_eq!(paths(&folder_with(&[("a", "a")]), &words("  ")), [""; 0]);
    }

    #[test]
    fn a_search_told_to_stop_stops() {
        let folder = folder_with(&[("a", "x"), ("b", "x"), ("c", "x")]);
        let mut heard = 0;
        search(folder.path(), &words("x"), |_| None, &mut |_| {
            heard += 1;
            heard < 2
        })
        .expect("it stops");
        assert_eq!(heard, 2);
    }
}
