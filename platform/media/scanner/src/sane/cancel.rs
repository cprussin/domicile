//! Keeps the drivers' reading threads from stopping halfway through a call.
//!
//! Many drivers read in a thread of their own, stop it at the end of each page
//! with `pthread_cancel`, and let that stop it anywhere (`sanei_thread.c`).
//! Stopped while it allocates, it never gives back the allocator's lock, then
//! waits for that lock as it exits, and the scan hangs for good.

use std::ffi::c_int;

/// Stops only at a call that may wait, such as a read or a write.
const DEFERRED: c_int = 0;

/// In place of the C library's, for the drivers this process loads: a thread
/// keeps to `DEFERRED`, whatever it asks for. This crate's `build.rs` exports
/// it.
///
/// # Safety
///
/// `before` is null or may be written.
#[no_mangle]
unsafe extern "C" fn pthread_setcanceltype(_wanted: c_int, before: *mut c_int) -> c_int {
    if !before.is_null() {
        // SAFETY: the caller's promise.
        unsafe { *before = DEFERRED };
    }
    0
}
