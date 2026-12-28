//! Deletes items forever.

use std::fs::{self, Permissions};
use std::io::{ErrorKind, Result};
use std::os::unix::fs::{MetadataExt as _, PermissionsExt as _};
use std::path::Path;

/// Deletes the item at `path` and everything in it, in folders its owner
/// locked too. A link's target stays.
pub fn remove(path: &Path) -> Result<()> {
    if fs::symlink_metadata(path)?.is_dir() {
        match fs::remove_dir_all(path) {
            Err(why) if why.kind() == ErrorKind::PermissionDenied => {
                unlock(path)?;
                fs::remove_dir_all(path)
            }
            removed => removed,
        }
    } else {
        fs::remove_file(path)
    }
}

/// Lets this user change `folder` and every folder in it.
fn unlock(folder: &Path) -> Result<()> {
    let mode = fs::symlink_metadata(folder)?.mode();
    fs::set_permissions(folder, Permissions::from_mode(mode | 0o700))?;
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        if entry.file_type()?.is_dir() {
            unlock(&entry.path())?;
        }
    }
    Ok(())
}
