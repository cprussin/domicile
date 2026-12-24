//! Puts files where the app asked, whole or not at all.

use std::ffi::OsString;
use std::io::{BufWriter, ErrorKind};
use std::os::unix::fs::PermissionsExt as _;
use std::path::{Path, PathBuf};

use tempfile::NamedTempFile;

use crate::wire::{Clash, SavedFile};

/// What came of putting files in place.
#[derive(Debug, PartialEq)]
pub enum Placed {
    All(Vec<SavedFile>),
    /// These are there already, so none was put in place.
    Taken(Vec<PathBuf>),
}

/// Makes a file at each of `paths` with `write`, given its place in the list.
///
/// All are written before any is put in place, so running out of room leaves
/// nothing behind.
pub fn place<E: From<std::io::Error>>(
    paths: &[PathBuf],
    clash: Clash,
    write: impl Fn(usize, &mut BufWriter<&std::fs::File>) -> Result<(), E>,
) -> Result<Placed, E> {
    let taken: Vec<PathBuf> = match clash {
        Clash::Ask => paths.iter().filter(|path| path.exists()).cloned().collect(),
        Clash::Number | Clash::Replace => Vec::new(),
    };
    if taken.is_empty() {
        let mut written = Vec::with_capacity(paths.len());
        for (index, path) in paths.iter().enumerate() {
            let folder = path.parent().unwrap_or(Path::new("/"));
            let file = tempfile::Builder::new()
                .prefix(".scan-")
                // As any new file: whatever the user's mask leaves.
                .permissions(std::fs::Permissions::from_mode(0o666))
                .tempfile_in(folder)?;
            let mut output = BufWriter::new(file.as_file());
            write(index, &mut output)?;
            output.into_inner().map_err(|why| why.into_error())?;
            written.push(file);
        }
        put(paths, written, clash).map_err(E::from)
    } else {
        Ok(Placed::Taken(taken))
    }
}

/// Gives each written file its name.
fn put(paths: &[PathBuf], written: Vec<NamedTempFile>, clash: Clash) -> std::io::Result<Placed> {
    let mut saved = Vec::with_capacity(paths.len());
    for (path, file) in paths.iter().zip(written) {
        let bytes = file.as_file().metadata()?.len();
        let path = match clash {
            Clash::Replace => {
                file.persist(path).map_err(|why| why.error)?;
                path.clone()
            }
            // One that came just now gets a number too: the rest are there.
            Clash::Ask | Clash::Number => put_beside(path, file)?,
        };
        saved.push(SavedFile { path, bytes });
    }
    Ok(Placed::All(saved))
}

/// Puts `file` at `path`, or at the first number after it that is free.
fn put_beside(path: &Path, mut file: NamedTempFile) -> std::io::Result<PathBuf> {
    let mut number = 1;
    loop {
        let to = if number == 1 {
            path.to_path_buf()
        } else {
            numbered(path, number)
        };
        match file.persist_noclobber(&to) {
            Ok(_) => return Ok(to),
            Err(why) if why.error.kind() == ErrorKind::AlreadyExists => {
                file = why.file;
                number += 1;
            }
            Err(why) => return Err(why.error),
        }
    }
}

/// "Bill 2.pdf" for "Bill.pdf".
fn numbered(path: &Path, number: usize) -> PathBuf {
    let mut name = OsString::from(path.file_stem().unwrap_or_default());
    name.push(format!(" {number}"));
    if let Some(extension) = path.extension() {
        name.push(".");
        name.push(extension);
    }
    path.with_file_name(name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write as _;

    fn save(folder: &Path, names: &[&str], clash: Clash) -> Placed {
        let paths: Vec<PathBuf> = names.iter().map(|name| folder.join(name)).collect();
        place(&paths, clash, |index, output| -> std::io::Result<()> {
            write!(output, "new {index}")
        })
        .expect("the folder takes files")
    }

    fn read(folder: &Path, name: &str) -> String {
        std::fs::read_to_string(folder.join(name)).expect("it is there")
    }

    #[test]
    fn a_taken_name_gets_a_number() {
        let folder = tempfile::tempdir().expect("a folder");
        let there = folder.path();
        std::fs::write(there.join("bill.pdf"), "old").expect("written");
        let saved = save(there, &["bill.pdf"], Clash::Number);
        assert_eq!(
            saved,
            Placed::All(vec![SavedFile {
                path: there.join("bill 2.pdf"),
                bytes: 5
            }])
        );
        assert_eq!(read(there, "bill.pdf"), "old");
        assert_eq!(read(there, "bill 2.pdf"), "new 0");
    }

    #[test]
    fn asking_saves_nothing_until_told() {
        let folder = tempfile::tempdir().expect("a folder");
        let there = folder.path();
        std::fs::write(there.join("b.pdf"), "old").expect("written");
        assert_eq!(
            save(there, &["a.pdf", "b.pdf"], Clash::Ask),
            Placed::Taken(vec![there.join("b.pdf")])
        );
        assert!(!there.join("a.pdf").exists());
        save(there, &["a.pdf", "b.pdf"], Clash::Replace);
        assert_eq!(read(there, "b.pdf"), "new 1");
    }

    #[test]
    fn a_failure_leaves_nothing() {
        let folder = tempfile::tempdir().expect("a folder");
        let paths = [folder.path().join("a"), folder.path().join("b")];
        let failed = place(&paths, Clash::Number, |index, _| match index {
            0 => Ok(()),
            _ => Err(std::io::Error::from(ErrorKind::StorageFull)),
        });
        assert!(failed.is_err());
        let left = std::fs::read_dir(folder.path()).expect("a folder").count();
        assert_eq!(left, 0);
    }
}
