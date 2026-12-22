//! Named memfds that stand in for dmabufs, and what in this process holds one.

use std::ffi::CStr;
use std::fs::File;
use std::os::fd::{FromRawFd as _, OwnedFd};

/// A new 4096-byte memfd named `name`, which llvmpipe imports as a dmabuf by
/// mapping it.
pub fn named_memfd(name: &CStr) -> OwnedFd {
    // SAFETY: a valid name, and flags the kernel defines.
    let raw = unsafe { libc::memfd_create(name.as_ptr(), libc::MFD_CLOEXEC) };
    assert!(
        raw >= 0,
        "memfd_create: {}",
        std::io::Error::last_os_error()
    );
    // SAFETY: a new fd that nothing else owns.
    let fd = unsafe { OwnedFd::from_raw_fd(raw) };
    File::from(fd.try_clone().expect("a memfd clones"))
        .set_len(4096)
        .expect("a memfd grows");
    fd
}

/// The fds and mappings in this process of the memfd named `name`.
pub fn holds_on(name: &str) -> usize {
    let fds = std::fs::read_dir("/proc/self/fd")
        .expect("lists fds")
        .filter_map(|entry| std::fs::read_link(entry.expect("an fd").path()).ok())
        .filter(|target| target.to_string_lossy().contains(name))
        .count();
    let maps = std::fs::read_to_string("/proc/self/maps")
        .expect("reads maps")
        .lines()
        .filter(|line| line.contains(name))
        .count();
    fds + maps
}
