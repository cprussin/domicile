//! Gives an item a new name, never one another item has.

use std::fs;
use std::io::{Error, ErrorKind, Result};
use std::os::unix::fs::MetadataExt as _;
use std::path::{Path, PathBuf};

use rustix::fs::{renameat_with, RenameFlags, CWD};
use rustix::io::Errno;

use crate::trouble::FilesError;

/// Gives the item at `path` the name `name`, in the same folder, and says
/// where it is. Fails with `AlreadyExists` when another item has it.
pub fn rename(path: &Path, name: &str) -> std::result::Result<PathBuf, FilesError> {
    let to = path.with_file_name(file_name(name)?);
    match move_to_free(path, &to) {
        Err(why) if why.kind() == ErrorKind::AlreadyExists && same_item(path, &to)? => {
            fs::rename(path, &to)?;
        }
        moved => moved?,
    }
    Ok(to)
}

/// `name`, if an item can have it.
pub fn file_name(name: &str) -> std::result::Result<&str, FilesError> {
    if name.is_empty() || name == "." || name == ".." || name.contains(['/', '\0']) {
        Err(FilesError::BadName(name.into()))
    } else {
        Ok(name)
    }
}

/// Whether `one` and `other` are one item, whose names differ at most in
/// capitals: a USB stick's drive tells those apart from no others.
fn same_item(one: &Path, other: &Path) -> Result<bool> {
    let folded = |path: &Path| path.to_string_lossy().to_lowercase();
    let id = |path: &Path| fs::symlink_metadata(path).map(|item| (item.dev(), item.ino()));
    Ok(folded(one) == folded(other) && id(one)? == id(other)?)
}

/// Moves `from` to `to` on the same drive, or fails with `AlreadyExists`
/// when something is there.
pub fn move_to_free(from: &Path, to: &Path) -> Result<()> {
    free_rename(from, to, &|from, to| {
        renameat_with(CWD, from, CWD, to, RenameFlags::NOREPLACE)
    })
}

/// As [`move_to_free`], through `without_replacing`. A file system that has
/// no such rename, such as NFS, is looked at first.
fn free_rename(
    from: &Path,
    to: &Path,
    without_replacing: &dyn Fn(&Path, &Path) -> rustix::io::Result<()>,
) -> Result<()> {
    match without_replacing(from, to) {
        Err(Errno::INVAL) => match fs::symlink_metadata(to) {
            Ok(_) => Err(ErrorKind::AlreadyExists.into()),
            Err(why) if why.kind() == ErrorKind::NotFound => fs::rename(from, to),
            Err(why) => Err(why),
        },
        moved => moved.map_err(Error::from),
    }
}

#[cfg(test)]
mod tests {
    use std::fs::{create_dir, hard_link, read_to_string, write};

    use tempfile::{tempdir, TempDir};

    use super::*;
    use crate::wire::Trouble;

    fn folder_with(files: &[&str]) -> TempDir {
        let folder = tempdir().expect("a folder");
        for name in files {
            write(folder.path().join(name), name).expect("a file");
        }
        folder
    }

    fn holds(folder: &TempDir, name: &str) -> Option<String> {
        read_to_string(folder.path().join(name)).ok()
    }

    #[test]
    fn an_item_takes_a_free_name() {
        let folder = folder_with(&["a"]);
        let renamed = rename(&folder.path().join("a"), "b").expect("the name is free");
        assert_eq!(renamed, folder.path().join("b"));
        assert_eq!(holds(&folder, "a"), None);
        assert_eq!(holds(&folder, "b"), Some("a".into()));
    }

    #[test]
    fn an_item_keeps_its_own_name() {
        let folder = folder_with(&["a"]);
        rename(&folder.path().join("a"), "a").expect("it has the name already");
        assert_eq!(holds(&folder, "a"), Some("a".into()));
    }

    #[test]
    fn another_items_name_is_refused_and_nothing_changes() {
        let folder = folder_with(&["a", "b"]);
        create_dir(folder.path().join("empty")).expect("a folder");
        for taken in ["b", "empty"] {
            let why = rename(&folder.path().join("a"), taken).expect_err("the name is taken");
            assert_eq!(why.trouble(), Trouble::Taken);
        }
        assert_eq!(holds(&folder, "a"), Some("a".into()));
        assert_eq!(holds(&folder, "b"), Some("b".into()));
    }

    #[test]
    fn a_name_that_leads_elsewhere_is_no_name() {
        let folder = folder_with(&["a"]);
        for bad in ["", ".", "..", "x/y", "/x", "nul\0"] {
            let why = rename(&folder.path().join("a"), bad).expect_err("not a name");
            assert_eq!(why.trouble(), Trouble::BadName, "{bad:?}");
        }
    }

    /// A drive that tells no capitals apart, such as a USB stick's, finds the
    /// item itself under its new name. A second hard link stands in for it.
    #[test]
    fn an_items_own_name_in_other_capitals_is_not_taken() {
        let folder = folder_with(&["photo.JPG"]);
        let at = |name: &str| folder.path().join(name);
        hard_link(at("photo.JPG"), at("photo.jpg")).expect("a hard link");
        assert_eq!(
            rename(&at("photo.JPG"), "photo.jpg").expect("the same item"),
            at("photo.jpg")
        );
    }

    #[test]
    fn a_drive_that_cannot_refuse_a_taken_name_is_looked_at_first() {
        let folder = folder_with(&["a", "b"]);
        let at = |name: &str| folder.path().join(name);
        let cannot = |_: &Path, _: &Path| Err(Errno::INVAL);
        let why = free_rename(&at("a"), &at("b"), &cannot).expect_err("the name is taken");
        assert_eq!(why.kind(), ErrorKind::AlreadyExists);
        free_rename(&at("a"), &at("c"), &cannot).expect("the name is free");
        assert_eq!(holds(&folder, "c"), Some("a".into()));
    }
}
