//! Picks a profile directory no other running desktop is using.
//!
//! Chromium allows one browser per profile. A second engine on a busy
//! `--user-data-dir` forwards its command line to the first and exits. So each
//! desktop locks its profile, and one that finds it locked tries `profile-2`,
//! `profile-3` and so on. Numbered profiles persist between runs.
//!
//! The lock is a `flock` on a file beside the profile. The kernel releases it
//! when the process dies, so a killed desktop leaves no stale lock. The
//! supervisor holds it, not the engine, so the profile stays locked across
//! engine restarts.
//!
//! Chromium's own lock on the profile does go stale. It names a process, and if
//! that number is another `chrome`'s by the next start, Chromium waits 20 s for
//! it to answer and then kills it. So a claim takes off the lock of an engine
//! that is gone.

use std::fs::{File, OpenOptions};
use std::io;
use std::os::fd::AsRawFd;
use std::os::unix::net::UnixStream;
use std::path::{Path, PathBuf};

/// A profile this process holds, for as long as this is alive.
pub struct Claimed {
    /// The directory the engine is handed as `--user-data-dir`.
    pub path: PathBuf,
    /// The lock. Dropping it closes the file and releases the profile.
    _held: File,
}

/// Locks the first of `kept`, `kept-2`, `kept-3`… that no other desktop holds.
///
/// Creates the parent directory of `kept` if needed.
pub fn claim(kept: &Path) -> io::Result<Claimed> {
    let parent = kept
        .parent()
        .expect("a profile directory is a path under a state home");
    std::fs::create_dir_all(parent)?;
    let mut number = 1;
    loop {
        let path = numbered(kept, number);
        if let Some(held) = hold(&path)? {
            forget_a_dead_engine(&path)?;
            return Ok(Claimed { path, _held: held });
        }
        number += 1;
    }
}

/// Returns `kept` for 1 and `kept-<number>` after it.
fn numbered(kept: &Path, number: u32) -> PathBuf {
    match number {
        1 => kept.to_path_buf(),
        _ => {
            let mut name = kept.as_os_str().to_os_string();
            name.push(format!("-{number}"));
            PathBuf::from(name)
        }
    }
}

/// Locks `profile`, or returns `None` when another desktop holds it.
fn hold(profile: &Path) -> io::Result<Option<File>> {
    let mut name = profile.as_os_str().to_os_string();
    name.push(".lock");
    let file = OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(PathBuf::from(name))?;
    // SAFETY: `flock` on a descriptor this function owns, which stays open for
    // the call.
    let taken = unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) };
    match taken {
        0 => Ok(Some(file)),
        _ => {
            let why = io::Error::last_os_error();
            match why.kind() {
                io::ErrorKind::WouldBlock => Ok(None),
                _ => Err(why),
            }
        }
    }
}

/// Removes the lock Chromium left on `profile`, unless its engine still
/// answers, as one that is shutting down does.
fn forget_a_dead_engine(profile: &Path) -> io::Result<()> {
    if answers(&profile.join("SingletonSocket"))? {
        return Ok(());
    }
    match std::fs::remove_file(profile.join("SingletonLock")) {
        Err(why) if why.kind() != io::ErrorKind::NotFound => Err(why),
        _ => Ok(()),
    }
}

/// Whether a process listens on the socket `link` leads to.
fn answers(link: &Path) -> io::Result<bool> {
    // Connects to the target: a profile's own path may be too long for a
    // socket's.
    let reached = std::fs::read_link(link).and_then(UnixStream::connect);
    match reached {
        Ok(_) => Ok(true),
        Err(why)
            if matches!(
                why.kind(),
                io::ErrorKind::NotFound | io::ErrorKind::ConnectionRefused
            ) =>
        {
            Ok(false)
        }
        Err(why) => Err(why),
    }
}
