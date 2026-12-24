//! Opens a browser's files, which an app in a sandbox may have made.

use std::fs::File;
use std::io::{Error, ErrorKind, Result};
use std::path::Path;

/// Refuses a pipe or a device at `path`, whose end may never come.
pub fn check(path: &Path) -> Result<()> {
    if std::fs::metadata(path)?.is_file() {
        Ok(())
    } else {
        Err(Error::new(ErrorKind::InvalidInput, "it is not a file"))
    }
}

/// Opens the file at `path` to read, or refuses it as [`check`] does.
pub fn open(path: &Path) -> Result<File> {
    check(path)?;
    File::open(path)
}
