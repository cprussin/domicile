//! Saved state: written so a disk that fills up or a crash never leaves half
//! of it, and read so a disk that fails isn't mistaken for having none.

use std::ffi::OsString;
use std::fs;
use std::io::{self, Write as _};
use std::os::unix::fs::OpenOptionsExt as _;
use std::path::Path;

/// What `path` holds, or `None` when there is no such file. After any other
/// failure, writing the file would lose what it holds.
pub fn read(path: &Path) -> io::Result<Option<Vec<u8>>> {
    match fs::read(path) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(why) if why.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(why) => Err(why),
    }
}

/// Writes `bytes` to `path`, creating its directory. When that fails, what
/// `path` held stays: the bytes go to a file beside it, renamed over it.
///
/// The file keeps its mode and any link to it. A new one is readable by its
/// user only.
pub fn write(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let linked = match path.canonicalize() {
        Ok(file) => file,
        Err(why) if why.kind() == io::ErrorKind::NotFound => path.to_path_buf(),
        Err(why) => return Err(why),
    };
    let path = linked.as_path();
    let name = path
        .file_name()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "no file name"))?;
    if let Some(directory) = path.parent() {
        fs::create_dir_all(directory)?;
    }
    let mut beside = OsString::from(".");
    beside.push(name);
    beside.push(format!(".{}", std::process::id()));
    let beside = path.with_file_name(beside);
    write_beside(&beside, path, bytes)
        .and_then(|()| fs::rename(&beside, path))
        .inspect_err(|_| {
            // The error told is the write's: a file left beside is the lesser
            // problem.
            let _ = fs::remove_file(&beside);
        })
}

/// Writes `bytes` to disk at `beside`, with the mode of `path` if there is one.
fn write_beside(beside: &Path, path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .mode(0o600)
        .open(beside)?;
    file.write_all(bytes)?;
    match fs::metadata(path) {
        Ok(held) => file.set_permissions(held.permissions())?,
        Err(why) if why.kind() == io::ErrorKind::NotFound => {}
        Err(why) => return Err(why),
    }
    file.sync_all()
}

#[cfg(test)]
mod tests {
    use std::os::unix::fs::{symlink, PermissionsExt as _};

    use super::*;

    fn mode(path: &Path) -> u32 {
        fs::metadata(path).unwrap().permissions().mode() & 0o777
    }

    fn files_in(directory: &Path) -> usize {
        fs::read_dir(directory).unwrap().count()
    }

    #[test]
    fn writes_a_file_whose_directory_is_missing_and_leaves_nothing_beside_it() {
        let state = tempfile::tempdir().unwrap();
        let path = state.path().join("domicile/agents.json");

        write(&path, b"new").unwrap();

        assert_eq!(fs::read(&path).unwrap(), b"new");
        assert_eq!(files_in(path.parent().unwrap()), 1);
        assert_eq!(mode(&path), 0o600);
    }

    #[test]
    fn keeps_a_link_and_the_mode_of_the_file_it_names() {
        let state = tempfile::tempdir().unwrap();
        let (path, file) = (state.path().join("agents.json"), state.path().join("file"));
        fs::write(&file, "old").unwrap();
        fs::set_permissions(&file, fs::Permissions::from_mode(0o640)).unwrap();
        symlink(&file, &path).unwrap();

        write(&path, b"new").unwrap();

        assert_eq!(fs::read_link(&path).unwrap(), file);
        assert_eq!(fs::read(&file).unwrap(), b"new");
        assert_eq!(mode(&file), 0o640);
    }

    #[test]
    fn only_a_missing_file_reads_as_none() {
        let state = tempfile::tempdir().unwrap();

        assert_eq!(read(&state.path().join("missing")).unwrap(), None);
        // Reading a directory fails, as reading a file on a bad disk does.
        assert!(read(state.path()).is_err());
    }

    #[test]
    fn never_truncates_what_the_file_held() {
        let state = tempfile::tempdir().unwrap();
        let (path, held) = (state.path().join("agents.json"), state.path().join("held"));
        fs::write(&path, "old").unwrap();
        fs::hard_link(&path, &held).unwrap();

        write(&path, b"new").unwrap();

        assert_eq!(fs::read(&path).unwrap(), b"new");
        assert_eq!(fs::read(&held).unwrap(), b"old");
    }

    #[test]
    fn a_write_that_fails_leaves_nothing_beside_the_file() {
        let state = tempfile::tempdir().unwrap();
        let path = state.path().join("agents.json");
        fs::create_dir(&path).unwrap();

        assert!(write(&path, b"new").is_err());
        assert_eq!(files_in(state.path()), 1);
    }
}
