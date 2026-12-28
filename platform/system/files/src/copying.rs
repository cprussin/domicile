//! Copies an item and everything in it.

use std::collections::HashMap;
use std::fs::{self, DirBuilder, File, Metadata, OpenOptions, Permissions};
use std::io::{self, ErrorKind, Read, Write};
use std::os::unix::fs::{
    symlink, DirBuilderExt as _, MetadataExt as _, OpenOptionsExt as _, PermissionsExt as _,
};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use rustix::fs::{
    fsetxattr, getxattr, getxattr_query, listxattr, listxattr_query, seek, SeekFrom, XattrFlags,
};
use rustix::io::Errno;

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

/// What a copy left out, and why.
type LeftOut = Vec<(PathBuf, FilesError)>;

/// What was copied, and how it was then.
#[derive(Debug, Default)]
pub struct Copied {
    pub left_out: LeftOut,
    seen: HashMap<PathBuf, Version>,
}

/// Tells one version of a file or link from the next: its size, and when its
/// contents changed. A folder has none: what is in it does.
type Version = Option<(u64, SystemTime)>;

fn version(item: &Metadata) -> io::Result<Version> {
    Ok(if item.is_dir() {
        None
    } else {
        Some((item.len(), item.modified()?))
    })
}

impl Copied {
    /// What is at `path`, or in it, that this copy has not, or has otherwise.
    pub fn missed(&self, path: &Path) -> io::Result<LeftOut> {
        let item = match fs::symlink_metadata(path) {
            Err(why) if why.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
            item => item?,
        };
        if self.seen.get(path) != Some(&version(&item)?) {
            return Ok(vec![(path.to_path_buf(), FilesError::Changed)]);
        }
        let mut missed = Vec::new();
        if item.is_dir() {
            for entry in fs::read_dir(path)? {
                missed.extend(self.missed(&entry?.path())?);
            }
        }
        Ok(missed)
    }
}

/// Copies the item at `from` to `to`, where nothing is. A copy keeps its
/// permissions and dates, and a link stays a link.
///
/// Fails when the item itself cannot be copied, the drive is full or `going`
/// says to stop, leaving what it had copied. Anything else in the item that
/// cannot be copied is left out, and returned with why.
pub fn copy(from: &Path, to: &Path, going: &mut Going<'_>) -> Result<Copied, FilesError> {
    let mut copied = Copied::default();
    copy_item(from, to, going, &mut copied)?;
    Ok(copied)
}

fn copy_item(
    from: &Path,
    to: &Path,
    going: &mut Going<'_>,
    copied: &mut Copied,
) -> Result<(), FilesError> {
    let item = fs::symlink_metadata(from)?;
    copied.seen.insert(from.to_path_buf(), version(&item)?);
    if item.is_symlink() {
        Ok(symlink(fs::read_link(from)?, to)?)
    } else if item.is_dir() {
        let entries = fs::read_dir(from)?;
        DirBuilder::new().mode(0o700).create(to)?;
        for entry in entries {
            let name = entry?.file_name();
            let inner = from.join(&name);
            match copy_item(&inner, &to.join(&name), going, copied) {
                // Once either side can't be looked at, its drive is gone, and
                // so would each of the rest be.
                Err(why) if ends_it(&why) || !from.exists() || !to.exists() => return Err(why),
                Err(why) => copied.left_out.push((inner, why)),
                Ok(()) => {}
            }
        }
        Ok(keep(&item, from, &File::open(to)?)?)
    } else if item.is_file() {
        let mut source = File::open(from)?;
        let mut copy = OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(to)?;
        let copied = copy_contents(&mut source, &mut copy, going)
            .and_then(|()| Ok(keep(&item, from, &copy)?));
        if copied.is_err() {
            // Why it was not copied says more than why half of it stays, on a
            // drive that is gone.
            fs::remove_file(to).ok();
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

/// Copies the file `from` to the empty file `to`, with holes where it has them:
/// a virtual machine's disk can say it is larger than the drive.
fn copy_contents(from: &mut File, to: &mut File, going: &mut Going<'_>) -> Result<(), FilesError> {
    let item = from.metadata()?;
    // The system counts the blocks a file takes in 512 bytes.
    if item.blocks() * 512 >= item.len() {
        return copy_bytes(from, to, going);
    }
    let mut at = 0;
    loop {
        let (start, end) = match seek(&*from, SeekFrom::Data(at)) {
            Ok(start) => {
                let end = seek(&*from, SeekFrom::Hole(start)).map_err(io::Error::from)?;
                (start, Some(end))
            }
            // The rest is a hole.
            Err(Errno::NXIO) => (from.metadata()?.len().max(at), None),
            // Not a file system that tells where the holes are.
            Err(Errno::INVAL | Errno::NOTSUP) if at == 0 => return copy_bytes(from, to, going),
            Err(why) => return Err(io::Error::from(why).into()),
        };
        if start > at && !going(start - at) {
            return Err(FilesError::Canceled);
        }
        let Some(end) = end else {
            return Ok(to.set_len(start)?);
        };
        seek(&*from, SeekFrom::Start(start)).map_err(io::Error::from)?;
        seek(&*to, SeekFrom::Start(start)).map_err(io::Error::from)?;
        copy_bytes(&mut (&mut *from).take(end - start), to, going)?;
        at = end;
    }
}

/// Copies what `from` has to `to`, telling `going` as [`copy`] does.
pub fn copy_bytes(
    from: &mut impl Read,
    to: &mut impl Write,
    going: &mut Going<'_>,
) -> Result<(), FilesError> {
    let mut empty = true;
    loop {
        // The kernel does the copying, and shares the bytes where the drive
        // can.
        let copied = io::copy(&mut (&mut *from).take(AT_ONCE), to)?;
        // An empty file asks once too, as a folder can hold nothing else.
        if (copied > 0 || empty) && !going(copied) {
            return Err(FilesError::Canceled);
        }
        if copied == 0 {
            return Ok(());
        }
        empty = false;
    }
}

/// Gives `copy` the date and permissions of `item`, which is at `from`, but
/// none to run as its owner, and what the user noted on it. A drive such as a
/// USB stick's may keep none.
fn keep(item: &Metadata, from: &Path, copy: &File) -> io::Result<()> {
    // First, as a file no one may write takes no more notes.
    keep_notes(from, copy)?;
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

/// Gives `copy` the extended attributes of the user's that `from` has, such as
/// tags. One the drive does not take is left out.
fn keep_notes(from: &Path, copy: &File) -> io::Result<()> {
    let mut names = match listxattr_query(from) {
        Err(Errno::NOTSUP) => return Ok(()),
        length => vec![0; length?],
    };
    let length = listxattr(from, &mut names[..])?;
    let names = names[..length]
        .split(|&byte| byte == 0)
        .filter(|name| name.starts_with(b"user."));
    for name in names {
        let mut value = vec![0; getxattr_query(from, name)?];
        let length = getxattr(from, name, &mut value[..])?;
        match fsetxattr(copy, name, &value[..length], XattrFlags::empty()) {
            Err(
                Errno::NOTSUP
                | Errno::PERM
                | Errno::ACCESS
                | Errno::NOSPC
                | Errno::DQUOT
                | Errno::TOOBIG
                | Errno::RANGE
                | Errno::INVAL,
            ) => {}
            kept => kept?,
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::fs::{create_dir, create_dir_all, read, read_link, set_permissions, write};
    use std::os::unix::fs::FileExt as _;
    use std::os::unix::net::UnixListener;
    use std::time::{Duration, UNIX_EPOCH};

    use rustix::fs::setxattr;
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
        let done = copy(&at("from"), &at("to"), &mut |more| {
            copied += more;
            true
        })
        .expect("it copies");
        assert!(done.left_out.is_empty());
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

    /// Such as the tags and stars other file managers give files.
    #[test]
    fn a_copy_keeps_what_the_user_noted_on_it() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        create_dir(at("from")).expect("a folder");
        write(at("from/a"), "a").expect("a file");
        for name in ["from", "from/a"] {
            setxattr(at(name), "user.xdg.tags", b"red", XattrFlags::empty()).expect("a tag");
        }
        // Last, as only the superuser tags a file that can't be written.
        set_permissions(at("from/a"), Permissions::from_mode(0o400)).expect("a mode");
        copy(&at("from"), &at("to"), &mut |_| true).expect("it copies");
        for name in ["to", "to/a"] {
            let mut tag = [0; 8];
            assert_eq!(
                getxattr(at(name), "user.xdg.tags", &mut tag),
                Ok(3),
                "{name}"
            );
            assert_eq!(&tag[..3], b"red");
        }
    }

    /// Such as a virtual machine's disk, which says it is larger than the drive.
    #[test]
    fn a_copy_of_a_file_with_holes_has_them_too() {
        const HOLE: u64 = 16 * 1024 * 1024;
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        let from = File::create(at("from")).expect("a file");
        from.write_all_at(b"start", 0).expect("room");
        from.write_all_at(b"middle", HOLE).expect("room");
        from.set_len(2 * HOLE).expect("room");

        let mut copied = 0;
        copy(&at("from"), &at("to"), &mut |more| {
            copied += more;
            true
        })
        .expect("it copies");
        assert_eq!(copied, 2 * HOLE);
        assert!(read(at("from")).expect("a file") == read(at("to")).expect("a file"));
        let blocks = |name: &str| fs::metadata(at(name)).expect("a file").blocks();
        assert!(blocks("to") <= blocks("from"), "{}", blocks("to"));
    }

    #[test]
    fn what_cannot_be_copied_is_left_out_and_told() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        create_dir(at("from")).expect("a folder");
        write(at("from/a"), "a").expect("a file");
        let _socket = UnixListener::bind(at("from/socket")).expect("a socket");

        let done = copy(&at("from"), &at("to"), &mut |_| true).expect("the rest copies");
        let paths: Vec<_> = done.left_out.into_iter().map(|(path, _)| path).collect();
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
    fn a_copy_ends_with_the_folder_it_goes_to() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        create_dir(at("from")).expect("a folder");
        for name in ["from/a", "from/b", "from/c"] {
            write(at(name), "a").expect("a file");
        }
        copy(&at("from"), &at("to"), &mut |_| {
            fs::remove_dir_all(at("to")).expect("it goes, as a drive does");
            true
        })
        .expect_err("not a list of each that is left");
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
