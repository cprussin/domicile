//! Where scanned pages are kept until the app is done with them:
//! `scanner` in Domicile's state folder, so pages not yet saved are there
//! after a crash.

use std::fs::{DirBuilder, File};
use std::io::BufWriter;
use std::os::unix::fs::DirBuilderExt as _;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use thiserror::Error;

pub struct Folder {
    path: PathBuf,
}

#[derive(Debug, Error)]
pub enum FolderError {
    #[error("the page could not be kept: {0}")]
    File(#[from] std::io::Error),
    #[error("the page could not be written: {0}")]
    Png(#[from] png::EncodingError),
    #[error("{} is not a page kept here", .0.display())]
    NotHere(PathBuf),
}

impl Folder {
    /// The folder at `path`, made for this user alone if it is not there.
    pub fn new(path: PathBuf) -> std::io::Result<Self> {
        DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(&path)?;
        Ok(Self { path })
    }

    /// Writes a new page with `write`, and gives its path. One that fails
    /// part way is removed.
    pub fn add(
        &self,
        write: impl FnOnce(BufWriter<File>) -> Result<(), png::EncodingError>,
    ) -> Result<PathBuf, FolderError> {
        let made = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |since| since.as_nanos());
        let path = self.path.join(format!("{made}.png"));
        write(BufWriter::new(File::create_new(&path)?)).map_err(|why| {
            // The write's own failure is the one to tell.
            let _ = std::fs::remove_file(&path);
            FolderError::Png(why)
        })?;
        Ok(path)
    }

    /// Deletes the page at `path`.
    pub fn remove(&self, path: &Path) -> Result<(), FolderError> {
        if path.parent() == Some(&self.path) {
            Ok(std::fs::remove_file(path)?)
        } else {
            Err(FolderError::NotHere(path.to_path_buf()))
        }
    }
}

#[cfg(test)]
mod tests {
    use std::io::Write as _;
    use std::os::unix::fs::PermissionsExt as _;

    use super::*;

    fn folder() -> (tempfile::TempDir, Folder) {
        let home = tempfile::tempdir().expect("a temporary folder");
        let folder = Folder::new(home.path().join("state/scanner")).expect("it is made");
        (home, folder)
    }

    #[test]
    fn it_is_for_this_user_alone() {
        let (_home, folder) = folder();
        let mode = std::fs::metadata(&folder.path).expect("it is there");
        assert_eq!(mode.permissions().mode() & 0o777, 0o700);
    }

    #[test]
    fn pages_are_added_and_removed() {
        let (_home, folder) = folder();
        let add = |text: &[u8]| folder.add(|mut file| Ok(file.write_all(text)?));
        let first = add(b"first").expect("added");
        let second = add(b"second").expect("added");
        assert_ne!(first, second);
        assert_eq!(std::fs::read(&first).expect("it is there"), b"first");
        folder.remove(&first).expect("removed");
        assert!(!first.exists() && second.exists());
    }

    #[test]
    fn a_page_that_fails_leaves_no_file() {
        let (_home, folder) = folder();
        let failed = folder.add(|_| Err(png::EncodingError::LimitsExceeded));
        assert!(matches!(failed, Err(FolderError::Png(_))));
        assert_eq!(
            std::fs::read_dir(&folder.path)
                .expect("it is there")
                .count(),
            0
        );
    }

    #[test]
    fn nothing_elsewhere_is_removed() {
        let (home, folder) = folder();
        let mine = home.path().join("mine.png");
        std::fs::write(&mine, "mine").expect("written");
        for path in [mine.clone(), folder.path.join("../../mine.png")] {
            assert!(matches!(folder.remove(&path), Err(FolderError::NotHere(_))));
        }
        assert!(mine.exists());
    }
}
