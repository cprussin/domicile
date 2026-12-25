//! A named pipe nobody writes to, for tests that must not wait on one.

use std::ffi::CString;
use std::os::unix::ffi::OsStrExt as _;
use std::path::{Path, PathBuf};

/// Makes one at `name` in `dir`.
pub fn pipe_in(dir: &Path, name: &str) -> PathBuf {
    let pipe = dir.join(name);
    let at = CString::new(pipe.as_os_str().as_bytes()).expect("no zero byte");
    // SAFETY: `at` is a C string that outlives the call.
    assert_eq!(unsafe { libc::mkfifo(at.as_ptr(), 0o600) }, 0);
    pipe
}
