//! Makes a file of bytes the app was given, such as a picture dragged from a
//! web page.

use std::collections::HashMap;
use std::fs::OpenOptions;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use crate::partial::{sweep, Partial};
use crate::rename::file_name;
use crate::transfer::keep_both;
use crate::trouble::FilesError;

/// Makes a file called `name` of `bytes` in the folder `into`, by another name
/// when something there has it, and says where it is.
pub fn save(into: &Path, name: &str, bytes: &[u8]) -> Result<PathBuf, FilesError> {
    let name = file_name(name)?;
    keep_both(&started(into, bytes)?.path, into, name)
}

/// The files being saved in parts, by where they are until they are whole.
#[derive(Default)]
pub struct Saving(Mutex<HashMap<PathBuf, Partial>>);

impl Saving {
    /// Makes a hidden file that starts with `bytes`, to be called `name` in the
    /// folder `into`, and says where it is.
    pub fn start(&self, into: &Path, name: &str, bytes: &[u8]) -> Result<PathBuf, FilesError> {
        file_name(name)?;
        let partial = started(into, bytes)?;
        let path = partial.path.clone();
        self.partials().insert(path.clone(), partial);
        Ok(path)
    }

    /// Gives the file at `path` its name, as [`save`] does.
    pub fn keep(&self, path: &Path, name: &str) -> Result<PathBuf, FilesError> {
        let name = file_name(name)?;
        let partial = self
            .partials()
            .remove(path)
            .ok_or(ErrorKind::NotFound)
            .map_err(std::io::Error::from)?;
        keep_both(&partial.path, path.parent().unwrap_or(path), name)
    }

    /// Deletes the file at `path` if it is one of these, and says whether it is.
    pub fn give_up(&self, path: &Path) -> bool {
        self.partials().remove(path).is_some()
    }

    fn partials(&self) -> MutexGuard<'_, HashMap<PathBuf, Partial>> {
        self.0.lock().expect("no thread panics holding it")
    }
}

/// A file in the folder `into` that starts with `bytes`, hidden until it is
/// whole.
fn started(into: &Path, bytes: &[u8]) -> Result<Partial, FilesError> {
    sweep(into);
    let partial = Partial::made_in(into)?;
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&partial.path)?
        .write_all(bytes)?;
    Ok(partial)
}

/// Adds `bytes` to the end of the file at `path`.
pub fn append(path: &Path, bytes: &[u8]) -> Result<(), FilesError> {
    OpenOptions::new()
        .append(true)
        .open(path)?
        .write_all(bytes)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_folder::Folder;
    use crate::wire::Trouble;

    #[test]
    fn a_file_is_saved_beside_one_with_its_name() {
        let folder = Folder::new();
        for (name, bytes) in [("cat.png", b"one"), ("cat (2).png", b"two")] {
            let saved = save(folder.path(), "cat.png", bytes).expect("there is room");
            assert_eq!(saved, folder.at(name));
            assert_eq!(folder.says(name).expect("text").as_bytes(), bytes);
        }
        assert_eq!(folder.names(""), ["cat (2).png", "cat.png"]);
    }

    /// Such as when the app closed while it saved a big file.
    #[test]
    fn the_next_save_deletes_what_one_left() {
        let folder = Folder::new();
        for name in [".domicile-files-1-0", ".domicile-files-1-0.lock"] {
            std::fs::write(folder.at(name), "ha").expect("a file");
        }
        let saving = Saving::default();
        let first = saving
            .start(folder.path(), "one", b"1")
            .expect("there is room");
        let second = saving
            .start(folder.path(), "two", b"2")
            .expect("there is room");
        for (path, name) in [(first, "one"), (second, "two")] {
            saving.keep(&path, name).expect("still there");
        }
        assert_eq!(folder.names(""), ["one", "two"]);
    }

    #[test]
    fn a_name_that_is_no_name_leaves_nothing() {
        let folder = Folder::new();
        for name in ["", "..", "../cat.png", &"a".repeat(300)] {
            let refused = save(folder.path(), name, b"one").expect_err("no such name");
            assert_eq!(refused.trouble(), Trouble::BadName, "{name:?}");
        }
        assert_eq!(folder.names(""), [""; 0]);
    }
}
