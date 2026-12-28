//! Which files a confined process may open, by Landlock.

use std::fs::OpenOptions;
use std::io;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
use std::os::unix::fs::OpenOptionsExt;
use std::path::Path;

use crate::{checked, Allowed, ConfineError};

/// What every program needs of the system to start and run, where there is
/// one. Programs and their libraries, then what the C library, TLS and the
/// JavaScript engine read. Nothing here holds the user's data.
const SYSTEM: &[&str] = &[
    "/bin",
    "/lib",
    "/lib64",
    "/nix/store",
    "/sbin",
    "/usr",
    "/etc/ca-certificates",
    "/etc/gai.conf",
    "/etc/host.conf",
    "/etc/hosts",
    "/etc/ld.so.cache",
    "/etc/localtime",
    "/etc/nsswitch.conf",
    "/etc/pki",
    "/etc/resolv.conf",
    "/etc/services",
    "/etc/ssl",
    "/dev/random",
    "/dev/urandom",
    "/proc/cpuinfo",
    "/proc/meminfo",
    "/proc/self",
    "/proc/stat",
    "/proc/version",
    "/sys/devices/system/cpu",
];

/// Devices that hold nothing.
const WRITABLE: &[&str] = &["/dev/null"];

// `linux/landlock.h`.
const EXECUTE: u64 = 1 << 0;
const WRITE_FILE: u64 = 1 << 1;
const READ_FILE: u64 = 1 << 2;
const READ_DIR: u64 = 1 << 3;
const REMOVE_DIR: u64 = 1 << 4;
const REMOVE_FILE: u64 = 1 << 5;
const MAKE_CHAR: u64 = 1 << 6;
const MAKE_DIR: u64 = 1 << 7;
const MAKE_REG: u64 = 1 << 8;
const MAKE_SOCK: u64 = 1 << 9;
const MAKE_FIFO: u64 = 1 << 10;
const MAKE_BLOCK: u64 = 1 << 11;
const MAKE_SYM: u64 = 1 << 12;
/// Linking and renaming between directories.
const REFER: u64 = 1 << 13;
/// From version 3.
const TRUNCATE: u64 = 1 << 14;
/// From version 5.
const IOCTL_DEV: u64 = 1 << 15;

/// Abstract Unix sockets and signals. From version 6.
const SCOPES: u64 = 1 << 0 | 1 << 1;

const CREATE_RULESET_VERSION: libc::c_uint = 1;
const RULE_PATH_BENEATH: libc::c_int = 1;

const READ: u64 = EXECUTE | READ_FILE | READ_DIR;
const WRITE: u64 = READ
    | WRITE_FILE
    | REMOVE_DIR
    | REMOVE_FILE
    | MAKE_DIR
    | MAKE_REG
    | MAKE_SOCK
    | MAKE_FIFO
    | REFER
    | TRUNCATE;
const EVERY: u64 = WRITE | MAKE_CHAR | MAKE_BLOCK | MAKE_SYM | IOCTL_DEV;
/// The rights a rule for anything but a directory may give.
const OF_A_FILE: u64 = EXECUTE | WRITE_FILE | READ_FILE | TRUNCATE | IOCTL_DEV;

#[repr(C)]
struct RulesetAttr {
    handled_access_fs: u64,
    handled_access_net: u64,
    scoped: u64,
}

#[repr(C, packed)]
struct PathBeneathAttr {
    allowed_access: u64,
    parent_fd: i32,
}

/// Refuses this process every file but the system's and `allowed`'s.
pub fn confine(allowed: &Allowed) -> Result<(), ConfineError> {
    let version = version()
        .and_then(renames)
        .map_err(ConfineError::NoLandlock)?;
    let ruleset = Ruleset::new(version)?;
    for path in SYSTEM {
        ruleset.allow_if_present(Path::new(path), READ)?;
    }
    for path in WRITABLE {
        ruleset.allow_if_present(Path::new(path), READ | WRITE_FILE)?;
    }
    for path in &allowed.read {
        ruleset.allow(path, READ)?;
    }
    let writing = if allowed.installs {
        WRITE | MAKE_SYM
    } else {
        WRITE
    };
    for path in &allowed.write {
        ruleset.allow(path, writing)?;
    }
    ruleset.enforce()?;
    Ok(())
}

/// The Landlock version this kernel has.
fn version() -> io::Result<libc::c_long> {
    // SAFETY: asking for the version reads no attributes.
    checked(unsafe {
        libc::syscall(
            libc::SYS_landlock_create_ruleset,
            std::ptr::null::<RulesetAttr>(),
            0_usize,
            CREATE_RULESET_VERSION,
        )
    })
}

/// `version`, where it can allow a rename between directories: the first
/// refuses them all, and installing a package is one.
fn renames(version: libc::c_long) -> io::Result<libc::c_long> {
    if version < 2 {
        Err(io::ErrorKind::Unsupported.into())
    } else {
        Ok(version)
    }
}

/// The rights Landlock `version` knows.
fn known(version: libc::c_long) -> u64 {
    let unknown = [(3, TRUNCATE), (5, IOCTL_DEV)]
        .into_iter()
        .filter(|(from, _)| version < *from)
        .fold(0, |rights, (_, right)| rights | right);
    EVERY & !unknown
}

struct Ruleset {
    handle: OwnedFd,
    known: u64,
}

impl Ruleset {
    fn new(version: libc::c_long) -> io::Result<Self> {
        let known = known(version);
        let attributes = RulesetAttr {
            handled_access_fs: known,
            handled_access_net: 0,
            scoped: if version < 6 { 0 } else { SCOPES },
        };
        // SAFETY: `attributes` outlives the call, which reads its size. An
        // older kernel accepts the fields it lacks when they are zero.
        let handle = checked(unsafe {
            libc::syscall(
                libc::SYS_landlock_create_ruleset,
                &raw const attributes,
                size_of::<RulesetAttr>(),
                0,
            )
        })?;
        Ok(Self {
            // SAFETY: the call returned a new descriptor, which nothing else
            // holds.
            handle: unsafe { OwnedFd::from_raw_fd(handle as i32) },
            known,
        })
    }

    fn allow_if_present(&self, path: &Path, rights: u64) -> Result<(), ConfineError> {
        match self.allow(path, rights) {
            Err(ConfineError::Path { why, .. }) if why.kind() == io::ErrorKind::NotFound => Ok(()),
            result => result,
        }
    }

    /// Gives `rights` over the file `path` leads to, or the directory and all
    /// it holds.
    fn allow(&self, path: &Path, rights: u64) -> Result<(), ConfineError> {
        self.rule(path, rights).map_err(|why| ConfineError::Path {
            path: path.to_path_buf(),
            why,
        })
    }

    fn rule(&self, path: &Path, rights: u64) -> io::Result<()> {
        let file = OpenOptions::new()
            .read(true)
            .custom_flags(libc::O_PATH)
            .open(path)?;
        let applicable = if file.metadata()?.is_dir() {
            rights
        } else {
            rights & OF_A_FILE
        };
        let rule = PathBeneathAttr {
            allowed_access: applicable & self.known,
            parent_fd: file.as_raw_fd(),
        };
        // SAFETY: `rule` and the descriptors in it outlive the call.
        checked(unsafe {
            libc::syscall(
                libc::SYS_landlock_add_rule,
                self.handle.as_raw_fd(),
                RULE_PATH_BENEATH,
                &raw const rule,
                0,
            )
        })?;
        Ok(())
    }

    fn enforce(self) -> io::Result<()> {
        // SAFETY: takes a descriptor this owns, and flags.
        checked(unsafe {
            libc::syscall(libc::SYS_landlock_restrict_self, self.handle.as_raw_fd(), 0)
        })?;
        Ok(())
    }
}
