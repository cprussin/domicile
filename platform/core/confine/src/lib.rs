//! Confines this process, and every program it starts from then on, with
//! Landlock (files) and seccomp (sockets and what Landlock leaves out). Needs
//! no privilege and no other program.
//!
//! See `docs/architecture/SHELL-BUILD-CONFINEMENT.md`.

pub mod arguments;
mod files;
mod left_behind;
mod own_maps;
mod starting;
mod system_calls;

pub use starting::run;

use std::io;
use std::os::fd::OwnedFd;
use std::path::PathBuf;

/// What a confined program may reach besides the system's own files.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Allowed {
    /// Files and directories, with all they hold, it may read and run.
    pub read: Vec<PathBuf>,
    /// Files and directories, with all they hold, it may change too.
    pub write: Vec<PathBuf>,
    pub sockets: Sockets,
    /// Whether it may make symlinks where it may write, and set the mode,
    /// owner and times of a file it has open, as a package manager does.
    /// Whoever reads what it leaves behind may follow a symlink out of the
    /// box, and it may open files it can only read.
    pub installs: bool,
}

/// The sockets a confined program may open.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum Sockets {
    #[default]
    None,
    /// Internet sockets.
    Internet,
    /// Unix sockets that listen, and connect to nothing.
    Listening,
}

/// Why this process is not confined.
#[derive(Debug, thiserror::Error)]
pub enum ConfineError {
    #[error(
        "this kernel cannot limit what a program reaches: it needs Landlock \
         (Linux 5.19 or later, with `landlock` in its `lsm=` list): {0}"
    )]
    NoLandlock(io::Error),
    #[error("cannot allow {}: {why}", .path.display())]
    Path { path: PathBuf, why: io::Error },
    #[error("cannot run {}: {why}", .program.display())]
    Program { program: PathBuf, why: io::Error },
    #[error("cannot confine this process: {0}")]
    System(#[from] io::Error),
}

/// Limits this process and what it starts to `allowed`, for good. Returns
/// where to answer for it (see [`own_maps`]).
///
/// Call it from the only thread: the limits are the calling thread's.
fn confine(allowed: &Allowed) -> Result<OwnedFd, ConfineError> {
    // SAFETY: each call takes integers only.
    unsafe {
        // Without this, neither limit can be set without privilege, and a
        // setuid program would run with its owner's.
        checked(libc::prctl(libc::PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0).into())?;
        // An inherited descriptor reaches past both limits.
        checked(libc::syscall(
            libc::SYS_close_range,
            3,
            libc::c_uint::MAX,
            libc::CLOSE_RANGE_CLOEXEC,
        ))?;
    }
    files::confine(allowed)?;
    Ok(system_calls::confine(allowed)?)
}

/// Has this process sent `signal` when the one that started it ends.
fn signaled_with_the_parent(signal: libc::c_int) -> io::Result<()> {
    // SAFETY: takes integers only.
    checked(unsafe { libc::prctl(libc::PR_SET_PDEATHSIG, signal) }.into())?;
    Ok(())
}

/// A system call's result, or its error.
fn checked(result: libc::c_long) -> io::Result<libc::c_long> {
    if result < 0 {
        Err(io::Error::last_os_error())
    } else {
        Ok(result)
    }
}
