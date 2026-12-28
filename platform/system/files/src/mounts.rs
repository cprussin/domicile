//! Where drives are mounted.

use std::ffi::OsString;
use std::io::Result;
use std::os::unix::ffi::OsStringExt as _;
use std::path::{Path, PathBuf};

/// Where each drive is mounted, but those the kernel mounts once something
/// looks: looking would mount them.
pub fn mounts() -> Result<Vec<PathBuf>> {
    Ok(mounts_in(&std::fs::read("/proc/self/mountinfo")?))
}

/// Whether something is mounted at `path` or in it.
pub fn holds_a_mount(path: &Path, mounts: &[PathBuf]) -> bool {
    mounts.iter().any(|mount| mount.starts_with(path))
}

/// The mount points `mountinfo` lists. See proc_pid_mountinfo(5).
fn mounts_in(mountinfo: &[u8]) -> Vec<PathBuf> {
    mountinfo
        .split(|&byte| byte == b'\n')
        .filter_map(|line| {
            let mut fields = line.split(|&byte| byte == b' ');
            let mount = fields.nth(4)?;
            // Optional fields end with a lone hyphen, before the type.
            let kind = fields.skip_while(|field| *field != b"-").nth(1)?;
            (kind != b"autofs").then(|| PathBuf::from(OsString::from_vec(unescaped(mount))))
        })
        .collect()
}

/// `field` with each `\ooo` as its byte: the kernel escapes spaces, tabs, line
/// ends and backslashes.
fn unescaped(field: &[u8]) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(field.len());
    let mut rest = field;
    while let Some((&byte, after)) = rest.split_first() {
        let escaped = (byte == b'\\')
            .then(|| after.get(..3))
            .flatten()
            .and_then(|octal| u8::from_str_radix(std::str::from_utf8(octal).ok()?, 8).ok());
        bytes.push(escaped.unwrap_or(byte));
        rest = if escaped.is_some() {
            &after[3..]
        } else {
            after
        };
    }
    bytes
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_drives_mount_point_is_read_with_its_spaces() {
        let mountinfo = b"22 1 8:1 / / rw,relatime shared:1 - ext4 /dev/sda1 rw\n\
            40 22 8:17 / /run/media/me/My\\040Stick rw shared:2 master:3 - vfat /dev/sdb1 rw\n\
            41 22 0:50 / /net rw - autofs systemd-1 rw\n";
        assert_eq!(
            mounts_in(mountinfo),
            vec![PathBuf::from("/"), "/run/media/me/My Stick".into()]
        );
    }

    #[test]
    fn a_folder_holds_what_is_mounted_in_it() {
        let mounts = ["/".into(), "/home/me/usb".into()];
        assert!(holds_a_mount(Path::new("/home/me"), &mounts));
        assert!(holds_a_mount(Path::new("/home/me/usb"), &mounts));
        assert!(!holds_a_mount(Path::new("/home/me/us"), &mounts));
    }
}
