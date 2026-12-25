//! Finds the drives mounted in the home that a server or a program answers
//! for, such as an NFS share or sshfs.
//!
//! Reading one that has stopped answering blocks for good, so the file index
//! walks each on a thread of its own.

use std::collections::BTreeSet;
use std::io;
use std::path::Path;

use crate::file_changes::ancestry;
use crate::home_walk::{Directory, Entry};

/// Filesystems whose reads wait on a server. `autofs` mounts one when read.
const ON_A_SERVER: [&str; 9] = [
    "9p", "afs", "autofs", "ceph", "cifs", "nfs", "nfs4", "smb3", "smbfs",
];

/// The drives in `mountinfo`, the text of `/proc/self/mountinfo`, that are
/// mounted under `home`, relative to it.
///
/// `home` must be free of links, as the kernel's paths are. Drives that
/// `omitted` matches, or that sit under a directory it matches, are left out:
/// the walk never reads them.
pub fn drives_under(mountinfo: &str, home: &Path, omitted: &impl Fn(&str) -> bool) -> Vec<String> {
    // A set, since one mounted over another has the same mount point.
    let drives: BTreeSet<String> = mountinfo
        .lines()
        .filter_map(|line| {
            // See proc_pid_mountinfo(5): the mount point is the fifth field,
            // and the type follows a lone dash.
            let (mount, filesystem) = line.split_once(" - ")?;
            let kind = filesystem.split(' ').next()?;
            let point = unescaped(mount.split(' ').nth(4)?);
            let named = Path::new(&point).strip_prefix(home).ok()?.to_str()?;
            let walked = !named.is_empty() && !ancestry(named).any(omitted);
            (walked && may_stop_answering(kind)).then(|| named.to_string())
        })
        .collect();
    drives.into_iter().collect()
}

/// The one of `drives` that holds `path`: the innermost, when one is mounted
/// in another. A drive's own directory is not on it.
pub fn drive_of<'a>(path: &str, drives: &'a [String]) -> Option<&'a String> {
    drives
        .iter()
        .filter(|drive| {
            path.strip_prefix(drive.as_str())
                .is_some_and(|inside| inside.starts_with('/'))
        })
        .max_by_key(|drive| drive.len())
}

/// A [`Directory`] that does not read `drives`, so a walk offers each one as a
/// leaf and goes on.
pub struct WithoutDrives<'a, D: Directory> {
    pub directory: &'a D,
    pub drives: &'a [String],
    pub home: &'a Path,
}

impl<D: Directory> Directory for WithoutDrives<'_, D> {
    fn read(&self, path: &Path) -> io::Result<Vec<Entry>> {
        if self
            .drives
            .iter()
            .any(|drive| self.home.join(drive) == path)
        {
            Err(io::Error::other("a drive, which is walked apart"))
        } else {
            self.directory.read(path)
        }
    }
}

/// Whether reads of filesystem `kind` wait on a server or another program.
///
/// `fuseblk` is left out: it is a local disk, such as an NTFS one.
fn may_stop_answering(kind: &str) -> bool {
    ON_A_SERVER.contains(&kind) || kind == "fuse" || kind.starts_with("fuse.")
}

/// `path` with the octal escapes the kernel writes spaces, tabs, newlines and
/// backslashes as.
fn unescaped(path: &str) -> String {
    [
        ("\\040", " "),
        ("\\011", "\t"),
        ("\\012", "\n"),
        ("\\134", "\\"),
    ]
    .iter()
    .fold(path.to_string(), |path, (escape, character)| {
        path.replace(escape, character)
    })
}
