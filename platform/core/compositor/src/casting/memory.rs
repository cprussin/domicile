//! A `memfd` mapped into the compositor, for one shm stream buffer or one
//! window frame for an engine on the CPU (see `crate::memory_frames`).
//!
//! For a stream, the PipeWire thread creates it and hands the consumer its fd.
//! The Wayland thread writes frames into the mapping while the buffer is lent
//! to it.

use std::ffi::CStr;
use std::fs::File;
use std::os::fd::{AsFd, BorrowedFd, FromRawFd as _, OwnedFd};
use std::ptr::NonNull;

/// Whoever gets the fd can write the memory, but not resize it or seal it
/// further.
const SEALS: libc::c_int = libc::F_SEAL_SHRINK | libc::F_SEAL_GROW | libc::F_SEAL_SEAL;

/// A shared, writable mapping of a `memfd` of a fixed size.
#[derive(Debug)]
pub struct Mapping {
    pointer: NonNull<u8>,
    length: usize,
    fd: OwnedFd,
}

// SAFETY: the mapping is plain memory. Writers are kept apart by the lending
// protocol: only the thread a buffer is lent to writes it.
unsafe impl Send for Mapping {}
// SAFETY: as above.
unsafe impl Sync for Mapping {}

impl Mapping {
    /// A new zeroed `memfd` of `length` bytes, mapped. `name` is what
    /// `/proc/<pid>/fd` shows.
    pub fn new(name: &CStr, length: usize) -> std::io::Result<Mapping> {
        // SAFETY: a valid name, and flags the kernel defines.
        let raw = unsafe {
            libc::memfd_create(name.as_ptr(), libc::MFD_CLOEXEC | libc::MFD_ALLOW_SEALING)
        };
        if raw < 0 {
            return Err(std::io::Error::last_os_error());
        }
        // SAFETY: a new fd that nothing else owns.
        let fd = unsafe { OwnedFd::from_raw_fd(raw) };
        File::from(fd.try_clone()?).set_len(length as u64)?;
        // SAFETY: a live memfd, and seals the kernel defines.
        if unsafe { libc::fcntl(raw, libc::F_ADD_SEALS, SEALS) } < 0 {
            return Err(std::io::Error::last_os_error());
        }
        // SAFETY: maps the whole of a file of `length` bytes.
        let pointer = unsafe {
            libc::mmap(
                std::ptr::null_mut(),
                length,
                libc::PROT_READ | libc::PROT_WRITE,
                libc::MAP_SHARED,
                raw,
                0,
            )
        };
        if pointer == libc::MAP_FAILED {
            return Err(std::io::Error::last_os_error());
        }
        Ok(Mapping {
            pointer: NonNull::new(pointer.cast()).expect("mmap does not return null on success"),
            length,
            fd,
        })
    }

    /// The mapping's bytes.
    ///
    /// # Safety
    ///
    /// The caller must hold the buffer: no other thread may touch it, and the
    /// consumer does not read it until it is queued.
    #[allow(clippy::mut_from_ref)] // The lending protocol gives exclusive access.
    pub unsafe fn bytes(&self) -> &mut [u8] {
        // SAFETY: a live mapping of `length` bytes; exclusivity is the
        // caller's obligation.
        unsafe { std::slice::from_raw_parts_mut(self.pointer.as_ptr(), self.length) }
    }

    pub fn len(&self) -> usize {
        self.length
    }
}

impl AsFd for Mapping {
    fn as_fd(&self) -> BorrowedFd<'_> {
        self.fd.as_fd()
    }
}

impl Drop for Mapping {
    fn drop(&mut self) {
        // SAFETY: the mapping `new` made, unmapped once.
        unsafe { libc::munmap(self.pointer.as_ptr().cast(), self.length) };
    }
}

#[cfg(test)]
mod tests {
    use std::io::Read as _;
    use std::os::fd::{AsFd as _, AsRawFd as _};

    use super::Mapping;

    #[test]
    fn what_is_written_reaches_the_fd() {
        let mapping = Mapping::new(c"test", 8).expect("a memfd");

        // SAFETY: this test is the only user.
        unsafe { mapping.bytes() }.copy_from_slice(b"frame!!!");

        let mut read = String::new();
        std::fs::File::from(mapping.as_fd().try_clone_to_owned().expect("dup"))
            .read_to_string(&mut read)
            .expect("reads");
        assert_eq!(read, "frame!!!");
    }

    #[test]
    fn the_fd_keeps_its_size() {
        let mapping = Mapping::new(c"test", 8).expect("a memfd");
        let file = std::fs::File::from(mapping.as_fd().try_clone_to_owned().expect("dup"));

        for size in [0, 4, 16] {
            assert!(file.set_len(size).is_err(), "resized to {size}");
        }

        assert_eq!(file.metadata().expect("a file").len(), 8);
    }

    #[test]
    fn the_fd_takes_no_more_seals() {
        let mapping = Mapping::new(c"test", 8).expect("a memfd");
        // SAFETY: a live fd, and seals the kernel defines.
        let sealed = unsafe {
            libc::fcntl(
                mapping.as_fd().as_raw_fd(),
                libc::F_ADD_SEALS,
                libc::F_SEAL_FUTURE_WRITE,
            )
        };
        assert_eq!(sealed, -1);
    }
}
