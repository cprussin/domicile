//! Lets each confined program read its own memory map, and nothing more.
//!
//! The C library finds the main thread's stack in `/proc/self/maps`, and Dart
//! and Bun stop without it. Landlock can open the `/proc` entry of one process
//! by name, or of all of them, but not each process's own.
//!
//! So the kernel asks here about each file opened to read. A program that
//! names `/proc/self/maps` is handed its own. For any other name the call goes
//! on as it was made, to be judged by Landlock.

use std::ffi::CStr;
use std::fs::File;
use std::io;
use std::mem::zeroed;
use std::os::fd::{AsRawFd, BorrowedFd};

use crate::checked;

const OWN_MAPS: &CStr = c"/proc/self/maps";
const NAME_LENGTH: usize = OWN_MAPS.to_bytes_with_nul().len();

/// Answers the next call `asking` waits on.
pub fn answer(asking: BorrowedFd<'_>) -> io::Result<()> {
    // SAFETY: a plain structure, which the kernel wants zeroed.
    let mut call: libc::seccomp_notif = unsafe { zeroed() };
    // SAFETY: `call` outlives the request, which fills it.
    let heard = checked(
        unsafe {
            libc::ioctl(
                asking.as_raw_fd(),
                libc::SECCOMP_IOCTL_NOTIF_RECV,
                &raw mut call,
            )
        }
        .into(),
    );
    heard
        .and_then(|_| match maps_asked_for(&call) {
            // The caller's number may be another's by now, unless the call
            // still waits, which handing it over checks.
            Some(maps) => hand_over(asking, call.id, &maps).or_else(|why| {
                // Such as a caller with no room for another file.
                respond(asking, call.id, Response::Fails(why))
            }),
            None => respond(asking, call.id, Response::GoesOn),
        })
        .or_else(|why| match why.raw_os_error() {
            // The caller is gone, or a signal came first.
            Some(libc::ENOENT | libc::EINTR) => Ok(()),
            _ => Err(why),
        })
}

/// The caller's memory map, if that is what it opens.
fn maps_asked_for(call: &libc::seccomp_notif) -> Option<File> {
    let caller = call.pid.cast_signed();
    if names_own_maps(caller, call.data.args[1]) {
        File::open(format!("/proc/{caller}/maps")).ok()
    } else {
        None
    }
}

/// Whether the text at `address` in `caller`'s memory is [`OWN_MAPS`].
fn names_own_maps(caller: libc::pid_t, address: u64) -> bool {
    let mut name = [0_u8; NAME_LENGTH];
    let into = libc::iovec {
        iov_base: name.as_mut_ptr().cast(),
        iov_len: NAME_LENGTH,
    };
    let from = libc::iovec {
        iov_base: address as *mut libc::c_void,
        iov_len: NAME_LENGTH,
    };
    // SAFETY: writes at most `NAME_LENGTH` bytes to `name`. The kernel checks
    // the other process's address.
    let read = unsafe { libc::process_vm_readv(caller, &raw const into, 1, &raw const from, 1, 0) };
    read == NAME_LENGTH as isize && name == OWN_MAPS.to_bytes_with_nul()
}

/// Has the call `id` return `maps`, opened in the caller.
fn hand_over(asking: BorrowedFd<'_>, id: u64, maps: &File) -> io::Result<()> {
    let given = libc::seccomp_notif_addfd {
        id,
        flags: libc::SECCOMP_ADDFD_FLAG_SEND as u32,
        srcfd: maps.as_raw_fd() as u32,
        newfd: 0,
        newfd_flags: libc::O_CLOEXEC as u32,
    };
    // SAFETY: `given` outlives the request, which reads it.
    checked(
        unsafe {
            libc::ioctl(
                asking.as_raw_fd(),
                libc::SECCOMP_IOCTL_NOTIF_ADDFD,
                &raw const given,
            )
        }
        .into(),
    )?;
    Ok(())
}

/// What becomes of a call.
enum Response {
    /// The kernel makes it, as if it had not asked.
    GoesOn,
    Fails(io::Error),
}

fn respond(asking: BorrowedFd<'_>, id: u64, response: Response) -> io::Result<()> {
    let (error, flags) = match response {
        Response::GoesOn => (0, libc::SECCOMP_USER_NOTIF_FLAG_CONTINUE as u32),
        Response::Fails(why) => (-why.raw_os_error().unwrap_or(libc::EIO), 0),
    };
    let response = libc::seccomp_notif_resp {
        id,
        val: 0,
        error,
        flags,
    };
    // SAFETY: `response` outlives the request, which reads it.
    checked(
        unsafe {
            libc::ioctl(
                asking.as_raw_fd(),
                libc::SECCOMP_IOCTL_NOTIF_SEND,
                &raw const response,
            )
        }
        .into(),
    )?;
    Ok(())
}
