//! The processes a confined program started: takes in those it leaves behind,
//! and ends them.

use std::fs;
use std::io;
use std::thread::sleep;
use std::time::{Duration, Instant};

use crate::checked;

/// How long ending them may take, against a program that starts others faster
/// than they are ended.
const TO_END: Duration = Duration::from_secs(5);

/// How many ended children to let go of before looking at anything else.
const AT_ONCE: usize = 1 << 16;

/// The confined processes among this one's children. It may have others, from
/// a program that became this one, and take in what those leave behind.
pub struct Children {
    /// How many system call filters this process has. A confined one has more,
    /// and can't lose any.
    filters: u32,
}

impl Children {
    /// Has the processes this one's children leave behind become its own.
    pub fn adopted() -> io::Result<Self> {
        // SAFETY: takes integers only.
        checked(unsafe { libc::prctl(libc::PR_SET_CHILD_SUBREAPER, 1, 0, 0, 0) }.into())?;
        let status = fs::read("/proc/self/status")?;
        let filters = number(&status, FILTERS)
            .ok_or_else(|| io::Error::other("this kernel does not count system call filters"))?;
        Ok(Self { filters })
    }

    pub fn are_left(&self) -> io::Result<bool> {
        Ok(!self.left()?.is_empty())
    }

    /// Ends each one, and theirs, which it adopts in turn. Returns the status
    /// of `child`, if it is among them.
    pub fn end(&self, child: libc::pid_t) -> io::Result<Option<libc::c_int>> {
        let by = Instant::now() + TO_END;
        let mut status = None;
        loop {
            // First, as looking through many that have ended takes long.
            status = status.or(ended(child)?);
            let left = self.left()?;
            if left.is_empty() || by <= Instant::now() {
                return Ok(status);
            }
            for one in left {
                // SAFETY: takes integers. A child's number stays its own until
                // it is waited for, above.
                checked(unsafe { libc::kill(one, libc::SIGKILL) }.into())?;
            }
            sleep(Duration::from_millis(1));
        }
    }

    fn left(&self) -> io::Result<Vec<libc::pid_t>> {
        let own = std::process::id();
        let confined = |pid: &libc::pid_t| {
            // Gone by now is no child of this process.
            fs::read(format!("/proc/{pid}/status")).is_ok_and(|status| {
                number(&status, "PPid:") == Some(own)
                    && number(&status, FILTERS) > Some(self.filters)
            })
        };
        let left: Vec<_> = listed(own)?.into_iter().filter(confined).collect();
        if left.is_empty() {
            Ok(every()?.into_iter().filter(confined).collect())
        } else {
            Ok(left)
        }
    }
}

/// Process `own`'s children as the kernel lists them. The list may miss some
/// when others end meanwhile, and not every kernel keeps it, but it keeps up
/// with a program that starts another and ends over and over. [`every`] doesn't.
fn listed(own: u32) -> io::Result<Vec<libc::pid_t>> {
    match fs::read_to_string(format!("/proc/{own}/task/{own}/children")) {
        Ok(children) => Ok(children
            .split_whitespace()
            .filter_map(|pid| pid.parse().ok())
            .collect()),
        Err(why) if why.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(why) => Err(why),
    }
}

/// Every process there is.
fn every() -> io::Result<Vec<libc::pid_t>> {
    Ok(fs::read_dir("/proc")?
        .filter_map(|entry| entry.ok()?.file_name().to_str()?.parse().ok())
        .collect())
}

/// Lets go of children that have ended, and returns the status of `child` if it
/// is one. Has `SIGCHLD` sent again when there may be more, so that a program
/// that ends many can't keep this process from its other work.
pub fn ended(child: libc::pid_t) -> io::Result<Option<libc::c_int>> {
    let mut found = None;
    for _ in 0..AT_ONCE {
        let mut status = 0;
        // SAFETY: `status` outlives the call.
        match checked(unsafe { libc::waitpid(-1, &raw mut status, libc::WNOHANG) }.into()) {
            Ok(0) => return Ok(found),
            Ok(one) if one == libc::c_long::from(child) => found = Some(status),
            Ok(_) => {}
            Err(why) if why.raw_os_error() == Some(libc::ECHILD) => return Ok(found),
            Err(why) => return Err(why),
        }
    }
    // SAFETY: takes an integer.
    checked(unsafe { libc::raise(libc::SIGCHLD) }.into())?;
    Ok(found)
}

const FILTERS: &str = "Seccomp_filters:";

/// The number on the line that starts with `label`, in what a
/// `/proc/<pid>/status` holds. Its first line has the program's name, which may
/// be any bytes, a line break written as `\n`.
fn number(status: &[u8], label: &str) -> Option<u32> {
    status
        .split(|byte| *byte == b'\n')
        .find_map(|line| line.strip_prefix(label.as_bytes()))
        .and_then(|rest| str::from_utf8(rest).ok()?.trim().parse().ok())
}

#[cfg(test)]
mod tests {
    use super::number;

    #[test]
    fn a_programs_name_does_not_pass_for_its_parent() {
        let status = b"Name:\t\xffPPid:\t1\\nPPid:\t1\nPPid:\t42\n";
        assert_eq!(number(status, "PPid:"), Some(42));
    }
}
