//! What is still being made: hidden beside where it goes until it is whole. A
//! lock says it is, so what a drive that went away kept is swept up later.

use std::fs::{self, File, OpenOptions};
use std::io::Result;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use rustix::fs::{flock, FlockOperation};

use crate::removing::remove;

const START: &str = ".domicile-files-";
const LOCK: &str = ".lock";

/// How many this process made, which names them.
static MADE: AtomicU64 = AtomicU64::new(0);

/// A place for something being made.
pub struct Partial {
    /// Where to make it. Nothing is there yet.
    pub path: PathBuf,
    lock: PathBuf,
    /// Locked for as long as it is open.
    _held: File,
}

impl Partial {
    pub fn made_in(folder: &Path) -> Result<Self> {
        let name = format!(
            "{START}{}-{}",
            std::process::id(),
            MADE.fetch_add(1, Ordering::Relaxed)
        );
        let lock = folder.join(format!("{name}{LOCK}"));
        let held = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&lock)?;
        // On a drive without locks this fails for whoever sweeps too.
        flock(&held, FlockOperation::NonBlockingLockExclusive).ok();
        Ok(Self {
            path: folder.join(name),
            lock,
            _held: held,
        })
    }
}

/// Deletes what was made, unless it was moved to where it goes. What can't be,
/// as its drive went away, is swept up later: the lock file says to.
impl Drop for Partial {
    fn drop(&mut self) {
        delete(&self.path, &self.lock);
    }
}

fn delete(made: &Path, lock: &Path) {
    if fs::symlink_metadata(made).is_err() || remove(made).is_ok() {
        fs::remove_file(lock).ok();
    }
}

/// Deletes what nobody is making anymore in `folder`. What can't be stays for
/// the next time.
pub fn sweep(folder: &Path) {
    let locks = fs::read_dir(folder)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            let made = name.strip_suffix(LOCK)?;
            made.starts_with(START)
                .then(|| (folder.join(made), entry.path()))
        });
    for (made, lock) in locks {
        let free = File::open(&lock)
            .is_ok_and(|lock| flock(&lock, FlockOperation::NonBlockingLockExclusive).is_ok());
        if free {
            delete(&made, &lock);
        }
    }
}

#[cfg(test)]
mod tests {
    use std::fs::{create_dir, read_dir, write};

    use tempfile::tempdir;

    use super::*;

    fn count(folder: &Path) -> usize {
        read_dir(folder).expect("a folder").count()
    }

    #[test]
    fn what_was_left_is_swept_up_and_what_is_being_made_is_not() {
        let folder = tempdir().expect("a folder");
        let left = folder.path().join(".domicile-files-1-0");
        create_dir(&left).expect("a folder");
        write(left.join("half"), "ha").expect("a file");
        write(folder.path().join(".domicile-files-1-0.lock"), "").expect("a file");
        let making = Partial::made_in(folder.path()).expect("a place");
        write(&making.path, "more").expect("a file");
        assert_eq!(count(folder.path()), 4);

        sweep(folder.path());
        assert!(making.path.exists());
        assert_eq!(count(folder.path()), 2);

        drop(making);
        assert_eq!(count(folder.path()), 0);
    }
}
