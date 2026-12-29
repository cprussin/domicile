//! A folder on disk for the tests to change.

use std::fs::{create_dir_all, read_dir, read_to_string, write};
use std::path::{Path, PathBuf};

use tempfile::{tempdir, TempDir};

pub struct Folder(TempDir);

impl Folder {
    pub fn new() -> Self {
        Self(tempdir().expect("a folder"))
    }

    pub fn path(&self) -> &Path {
        self.0.path()
    }

    pub fn at(&self, name: &str) -> PathBuf {
        self.path().join(name)
    }

    /// Puts a file at `name` that says `name`.
    pub fn file(&self, name: &str) {
        let path = self.at(name);
        create_dir_all(path.parent().expect("a folder")).expect("a folder");
        write(path, name).expect("a file");
    }

    pub fn says(&self, name: &str) -> Option<String> {
        read_to_string(self.at(name)).ok()
    }

    /// What `folder` holds, in order.
    pub fn names(&self, folder: &str) -> Vec<String> {
        let mut names: Vec<_> = read_dir(self.at(folder))
            .expect("a folder")
            .map(|entry| {
                let name = entry.expect("an item").file_name();
                name.into_string().expect("a UTF-8 name")
            })
            .collect();
        names.sort();
        names
    }
}
