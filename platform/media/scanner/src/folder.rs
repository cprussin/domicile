//! Where scanned pages are kept until the app is done with them, and files on
//! their way to another app, such as a mail to attach them to: `scanner` in
//! Domicile's state folder, so pages not yet saved are there after a crash.

use std::fs::{DirBuilder, File};
use std::io::{BufWriter, ErrorKind, Write as _};
use std::os::unix::fs::DirBuilderExt as _;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tempfile::NamedTempFile;
use thiserror::Error;

use crate::wire::Trouble;

pub struct Folder {
    pages: PathBuf,
    sent: PathBuf,
    profiles: PathBuf,
}

/// How long what no one asks to keep is kept: the app may be open twice, and
/// a mail unsent.
const KEPT: Duration = Duration::from_secs(3 * 24 * 60 * 60);

#[derive(Debug, Error)]
pub enum FolderError {
    #[error("the page could not be kept: {0}")]
    File(#[from] std::io::Error),
    #[error("the page could not be written: {0}")]
    Png(#[from] png::EncodingError),
    #[error("{} is not a page kept here", .0.display())]
    NotHere(PathBuf),
}

impl FolderError {
    pub fn trouble(&self) -> Trouble {
        match self {
            Self::File(why) | Self::Png(png::EncodingError::IoError(why)) => match why.kind() {
                ErrorKind::StorageFull | ErrorKind::QuotaExceeded => Trouble::DiskFull,
                _ => Trouble::Other,
            },
            Self::Png(_) | Self::NotHere(_) => Trouble::Other,
        }
    }
}

impl Folder {
    /// The folder at `path`, made for this user alone if it is not there.
    pub fn new(path: &Path) -> std::io::Result<Self> {
        let folder = Self {
            pages: path.join("pages"),
            sent: path.join("sent"),
            profiles: path.join("profiles"),
        };
        for path in [&folder.pages, &folder.sent, &folder.profiles] {
            DirBuilder::new().recursive(true).mode(0o700).create(path)?;
        }
        Ok(folder)
    }

    /// Where the file the app calls `path` goes: there, or among those sent
    /// to another app if it is only a name.
    pub fn place(&self, path: &Path) -> PathBuf {
        if path.is_absolute() {
            path.to_path_buf()
        } else {
            self.sent.join(path.file_name().unwrap_or_default())
        }
    }

    /// Keeps a color profile until the user deletes it, in the place of one
    /// with the same name.
    pub fn add_profile(&self, name: &str, profile: &[u8]) -> Result<PathBuf, FolderError> {
        let name: String = name
            .chars()
            .map(|c| if c == '/' || c.is_control() { ' ' } else { c })
            .collect();
        let path = self.profiles.join(format!("{}.icc", name.trim()));
        let mut file = NamedTempFile::new_in(&self.profiles)?;
        file.write_all(profile)?;
        file.persist(&path).map_err(|why| why.error)?;
        Ok(path)
    }

    /// The color profiles kept, by name.
    pub fn profiles(&self) -> Result<Vec<PathBuf>, FolderError> {
        let mut paths = Vec::new();
        for entry in std::fs::read_dir(&self.profiles)? {
            let path = entry?.path();
            if path.extension().is_some_and(|end| end == "icc") {
                paths.push(path);
            }
        }
        paths.sort();
        Ok(paths)
    }

    /// Deletes the old pages that are not in `keep`, and the old files sent.
    pub fn tidy(&self, keep: &[PathBuf]) -> Result<(), FolderError> {
        for folder in [&self.pages, &self.sent] {
            for entry in std::fs::read_dir(folder)? {
                let entry = entry?;
                // A file from the future is as good as new.
                let age = entry.metadata()?.modified()?.elapsed().unwrap_or_default();
                if age > KEPT && !keep.contains(&entry.path()) {
                    std::fs::remove_file(entry.path())?;
                }
            }
        }
        Ok(())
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
        let path = self.pages.join(format!("{made}.png"));
        write(BufWriter::new(File::create_new(&path)?)).map_err(|why| {
            // The write's own failure is the one to tell.
            let _ = std::fs::remove_file(&path);
            FolderError::Png(why)
        })?;
        Ok(path)
    }

    /// Deletes the page at `path`.
    pub fn remove(&self, path: &Path) -> Result<(), FolderError> {
        if path.parent() == Some(&self.pages) {
            Ok(std::fs::remove_file(path)?)
        } else {
            Err(FolderError::NotHere(path.to_path_buf()))
        }
    }
}

#[cfg(test)]
mod tests {
    use std::os::unix::fs::PermissionsExt as _;

    use super::*;

    fn folder() -> (tempfile::TempDir, Folder) {
        let home = tempfile::tempdir().expect("a temporary folder");
        let folder = Folder::new(&home.path().join("state/scanner")).expect("it is made");
        (home, folder)
    }

    #[test]
    fn it_is_for_this_user_alone() {
        let (_home, folder) = folder();
        let mode = std::fs::metadata(&folder.pages).expect("it is there");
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
    fn a_profile_takes_the_place_of_one_with_its_name() {
        let (_home, folder) = folder();
        let add = |name: &str, profile: &[u8]| folder.add_profile(name, profile).expect("kept");
        let film = add("Film", b"old");
        assert_eq!(add("Film", b"new"), film);
        assert_eq!(std::fs::read(&film).expect("it is there"), b"new");
        // It stays in the folder, whatever the name says.
        let climbing = add("../Glass/2026 ", b"glass");
        assert_eq!(climbing, folder.profiles.join(".. Glass 2026.icc"));
        assert_eq!(folder.profiles().expect("a list"), [climbing, film]);
    }

    #[test]
    fn a_page_that_fails_leaves_no_file() {
        let (_home, folder) = folder();
        let failed = folder.add(|_| Err(png::EncodingError::LimitsExceeded));
        assert!(matches!(failed, Err(FolderError::Png(_))));
        assert_eq!(
            std::fs::read_dir(&folder.pages)
                .expect("it is there")
                .count(),
            0
        );
    }

    #[test]
    fn old_pages_go_unless_the_app_keeps_them() {
        let (_home, folder) = folder();
        let add = || folder.add(|_| Ok(())).expect("added");
        let (new, old, kept) = (add(), add(), add());
        let sent = folder.place(Path::new("mail.pdf"));
        std::fs::write(&sent, "mail").expect("written");
        let before = SystemTime::now() - KEPT - Duration::from_secs(60);
        for path in [&old, &kept, &sent] {
            File::options()
                .write(true)
                .open(path)
                .and_then(|file| file.set_modified(before))
                .expect("it is this test's");
        }
        folder.tidy(std::slice::from_ref(&kept)).expect("tidied");
        assert!(new.exists() && kept.exists());
        assert!(!old.exists() && !sent.exists());
    }

    #[test]
    fn nothing_elsewhere_is_removed() {
        let (home, folder) = folder();
        let mine = home.path().join("mine.png");
        std::fs::write(&mine, "mine").expect("written");
        for path in [mine.clone(), folder.pages.join("../../mine.png")] {
            assert!(matches!(folder.remove(&path), Err(FolderError::NotHere(_))));
        }
        assert!(mine.exists());
    }
}
