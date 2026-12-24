//! Copies an item and everything in it.

use std::fs::{self, DirBuilder, File, Metadata, OpenOptions, Permissions};
use std::io::{self, ErrorKind, Read, Write};
use std::os::unix::fs::{symlink, DirBuilderExt as _, OpenOptionsExt as _, PermissionsExt as _};
use std::path::{Path, PathBuf};

use crate::trouble::FilesError;
use crate::wire::Trouble;

/// The bytes copied before the next look at whether to go on.
const AT_ONCE: u64 = 8 * 1024 * 1024;

/// Hears how many more bytes were copied, and says whether to go on.
pub type Going<'a> = dyn FnMut(u64) -> bool + 'a;

/// The bytes in the item at `path` and everything in it. What cannot be read
/// counts as nothing: copying it says why.
pub fn measure(path: &Path) -> u64 {
    match fs::symlink_metadata(path) {
        Ok(item) if item.is_file() => item.len(),
        Ok(item) if item.is_dir() => fs::read_dir(path).map_or(0, |entries| {
            entries.flatten().map(|entry| measure(&entry.path())).sum()
        }),
        _ => 0,
    }
}

/// Copies the item at `from` to `to`, where nothing is. A copy keeps its
/// permissions and dates, and a link stays a link.
///
/// Fails when the item itself cannot be copied, the drive is full or `going`
/// says to stop, leaving what it had copied. Anything else in the item that
/// cannot be copied is left out, and returned with why.
pub fn copy(
    from: &Path,
    to: &Path,
    going: &mut Going<'_>,
) -> Result<Vec<(PathBuf, FilesError)>, FilesError> {
    let mut failed = Vec::new();
    copy_item(from, to, going, &mut failed)?;
    Ok(failed)
}

fn copy_item(
    from: &Path,
    to: &Path,
    going: &mut Going<'_>,
    failed: &mut Vec<(PathBuf, FilesError)>,
) -> Result<(), FilesError> {
    let item = fs::symlink_metadata(from)?;
    if item.is_symlink() {
        Ok(symlink(fs::read_link(from)?, to)?)
    } else if item.is_dir() {
        let entries = fs::read_dir(from)?;
        DirBuilder::new().mode(0o700).create(to)?;
        for entry in entries {
            let name = entry?.file_name();
            let inner = from.join(&name);
            match copy_item(&inner, &to.join(&name), going, failed) {
                Err(why) if ends_it(&why) => return Err(why),
                Err(why) => failed.push((inner, why)),
                Ok(()) => {}
            }
        }
        Ok(keep(&item, &File::open(to)?)?)
    } else if item.is_file() {
        let mut source = File::open(from)?;
        let mut copy = OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(to)?;
        let copied =
            copy_bytes(&mut source, &mut copy, going).and_then(|()| Ok(keep(&item, &copy)?));
        if copied.is_err() {
            fs::remove_file(to)?;
        }
        copied
    } else {
        Err(FilesError::NoFile)
    }
}

/// Whether nothing more can be copied after `why`.
pub fn ends_it(why: &FilesError) -> bool {
    matches!(why.trouble(), Trouble::Canceled | Trouble::NoRoom)
}

/// Copies what `from` has to `to`, telling `going` as [`copy`] does.
pub fn copy_bytes(
    from: &mut impl Read,
    to: &mut impl Write,
    going: &mut Going<'_>,
) -> Result<(), FilesError> {
    loop {
        // The kernel does the copying, and shares the bytes where the drive
        // can.
        let copied = io::copy(&mut (&mut *from).take(AT_ONCE), to)?;
        if copied == 0 {
            return Ok(());
        }
        if !going(copied) {
            return Err(FilesError::Canceled);
        }
    }
}

/// Gives `copy` the date and permissions of `item`, but none to run as its
/// owner. A drive such as a USB stick's may keep neither.
fn keep(item: &Metadata, copy: &File) -> io::Result<()> {
    let permissions = Permissions::from_mode(item.permissions().mode() & 0o777);
    for kept in [
        copy.set_modified(item.modified()?),
        copy.set_permissions(permissions),
    ] {
        match kept {
            Err(why)
                if matches!(
                    why.kind(),
                    ErrorKind::PermissionDenied | ErrorKind::Unsupported
                ) => {}
            kept => kept?,
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::fs::{create_dir, create_dir_all, read, read_link, set_permissions, write};
    use std::os::unix::fs::MetadataExt as _;
    use std::os::unix::net::UnixListener;
    use std::time::{Duration, UNIX_EPOCH};

    use tempfile::tempdir;

    use super::*;

    #[test]
    fn a_copy_keeps_contents_links_permissions_and_dates() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        let then = UNIX_EPOCH + Duration::from_secs(1_000_000);
        create_dir_all(at("from/deep")).expect("a folder");
        write(at("from/deep/run.sh"), "hello").expect("a file");
        symlink("deep/run.sh", at("from/link")).expect("a link");
        set_permissions(at("from/deep/run.sh"), Permissions::from_mode(0o4755)).expect("a mode");
        for name in ["from/deep/run.sh", "from/deep"] {
            File::open(at(name))
                .and_then(|item| item.set_modified(then))
                .expect("a date");
        }
        set_permissions(at("from/deep"), Permissions::from_mode(0o500)).expect("a mode");

        let mut copied = 0;
        let failed = copy(&at("from"), &at("to"), &mut |more| {
            copied += more;
            true
        })
        .expect("it copies");
        assert!(failed.is_empty());
        assert_eq!(copied, 5);
        assert_eq!(measure(&at("from")), 5);
        assert_eq!(read(at("to/deep/run.sh")).expect("a file"), b"hello");
        assert_eq!(
            read_link(at("to/link")).expect("a link"),
            Path::new("deep/run.sh")
        );
        for (name, mode) in [("to/deep/run.sh", 0o755), ("to/deep", 0o500)] {
            let copied = fs::metadata(at(name)).expect("it is there");
            // Never one that runs as its owner.
            assert_eq!(copied.mode() & 0o7777, mode, "{name}");
            assert_eq!(copied.modified().expect("a date"), then, "{name}");
        }
        // So the folder can be deleted.
        for name in ["from/deep", "to/deep"] {
            set_permissions(at(name), Permissions::from_mode(0o700)).expect("a mode");
        }
    }

    #[test]
    fn what_cannot_be_copied_is_left_out_and_told() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        create_dir(at("from")).expect("a folder");
        write(at("from/a"), "a").expect("a file");
        let _socket = UnixListener::bind(at("from/socket")).expect("a socket");

        let failed = copy(&at("from"), &at("to"), &mut |_| true).expect("the rest copies");
        let paths: Vec<_> = failed.into_iter().map(|(path, _)| path).collect();
        assert_eq!(paths, vec![at("from/socket")]);
        assert!(at("to/a").exists());
        copy(&at("from/socket"), &at("socket"), &mut |_| true).expect_err("no file to copy");
    }

    #[test]
    fn a_copy_told_to_stop_stops() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        create_dir(at("from")).expect("a folder");
        for name in ["from/a", "from/b", "from/c"] {
            write(at(name), "a").expect("a file");
        }
        let mut told = 0;
        let why = copy(&at("from"), &at("to"), &mut |_| {
            told += 1;
            told < 2
        })
        .expect_err("it was told to stop");
        assert!(matches!(why, FilesError::Canceled));
        assert_eq!(fs::read_dir(at("to")).expect("a folder").count(), 1);
    }

    #[test]
    fn a_copy_replaces_nothing() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        write(at("a"), "a").expect("a file");
        write(at("b"), "b").expect("a file");
        copy(&at("a"), &at("b"), &mut |_| true).expect_err("something is there");
        assert_eq!(read(at("b")).expect("kept"), b"b");
    }
}
