//! What a folder holds.

use std::fs::{self, FileType, Metadata};
use std::io::{ErrorKind, Result};
use std::path::Path;
use std::time::{Duration, UNIX_EPOCH};

use crate::mounts::mounts;
use crate::patience::Patience;
use crate::wire::{Item, ItemKind};

/// What a folder holds: the items, and how many more have names that are not
/// UTF-8.
#[derive(Debug, PartialEq)]
pub struct Listing {
    pub items: Vec<Item>,
    pub unnamed: u32,
}

/// Lists `folder`, one level deep. An item deleted meanwhile is left out, and
/// one that can't be read has only its kind.
pub fn list(folder: &Path) -> Result<Listing> {
    let mut listing = Listing {
        items: Vec::new(),
        unnamed: 0,
    };
    let real = folder.canonicalize()?;
    let mut drives = mounts()?;
    drives.retain(|drive| drive.parent() == Some(&real));
    let mut patience = Patience::default();
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let is = entry.file_type()?;
        let elsewhere =
            is.is_symlink() || is.is_dir() && drives.contains(&real.join(entry.file_name()));
        let mut look = |name: String| {
            if elsewhere {
                patience
                    .look(&entry.path(), move |path| item(name, path))
                    .unwrap_or_else(|| Err(ErrorKind::TimedOut.into()))
            } else {
                item(name, &entry.path())
            }
        };
        match entry.file_name().into_string() {
            Ok(name) => match look(name.clone()) {
                Ok(item) => listing.items.push(item),
                Err(why) if why.kind() == ErrorKind::NotFound => {}
                // Such as a drive that went away or no longer answers: only its
                // own item is unknown.
                Err(_) => listing.items.push(unread(name, is)),
            },
            Err(_) => listing.unnamed += 1,
        }
    }
    Ok(listing)
}

/// The item at `path`, called `name`.
pub fn item(name: String, path: &Path) -> Result<Item> {
    // Its own, not what a link leads to.
    let own = fs::symlink_metadata(path)?;
    let link = own.is_symlink();
    let target = if link {
        fs::metadata(path).ok()
    } else {
        Some(own.clone())
    };
    let kind = target.as_ref().map_or(ItemKind::BrokenLink, kind);
    let shown = target.unwrap_or(own);
    Ok(Item {
        name,
        kind,
        link,
        size: if kind == ItemKind::File {
            shown.len()
        } else {
            0
        },
        modified_ms: modified_ms(&shown),
    })
}

/// The item called `name`, by what its folder says it is.
fn unread(name: String, is: FileType) -> Item {
    Item {
        name,
        kind: if is.is_dir() {
            ItemKind::Folder
        } else if is.is_file() {
            ItemKind::File
        } else {
            ItemKind::Special
        },
        link: is.is_symlink(),
        size: 0,
        modified_ms: None,
    }
}

fn kind(metadata: &Metadata) -> ItemKind {
    if metadata.is_dir() {
        ItemKind::Folder
    } else if metadata.is_file() {
        ItemKind::File
    } else {
        ItemKind::Special
    }
}

fn modified_ms(metadata: &Metadata) -> Option<i64> {
    let millis = |since: Duration| i64::try_from(since.as_millis()).ok();
    match metadata.modified().ok()?.duration_since(UNIX_EPOCH) {
        Ok(since) => millis(since),
        Err(before) => millis(before.duration()).map(|before| -before),
    }
}

#[cfg(test)]
mod tests {
    use std::ffi::OsStr;
    use std::fs::{create_dir, write, File};
    use std::os::unix::ffi::OsStrExt as _;
    use std::os::unix::fs::{symlink, PermissionsExt as _};
    use std::os::unix::net::UnixListener;

    use rustix::process::getuid;
    use tempfile::tempdir;

    use super::*;

    fn item(name: &str, kind: ItemKind, link: bool, size: u64) -> Item {
        Item {
            name: name.into(),
            kind,
            link,
            size,
            modified_ms: None,
        }
    }

    /// `folder`'s items by name, without the times.
    fn listed(folder: &Path) -> Vec<Item> {
        let mut items = list(folder).expect("the folder lists").items;
        items.sort_by(|one, other| one.name.cmp(&other.name));
        for item in &mut items {
            item.modified_ms = None;
        }
        items
    }

    #[test]
    fn each_item_says_what_it_is_and_a_link_what_it_leads_to() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        write(at("a.txt"), "hello").expect("a file");
        create_dir(at("b")).expect("a folder");
        symlink("a.txt", at("c")).expect("a link");
        symlink("b", at("d")).expect("a link");
        symlink("gone", at("e")).expect("a link");
        let _socket = UnixListener::bind(at("f")).expect("a socket");

        assert_eq!(
            listed(folder.path()),
            vec![
                item("a.txt", ItemKind::File, false, 5),
                item("b", ItemKind::Folder, false, 0),
                item("c", ItemKind::File, true, 5),
                item("d", ItemKind::Folder, true, 0),
                item("e", ItemKind::BrokenLink, true, 0),
                item("f", ItemKind::Special, false, 0),
            ]
        );
    }

    #[test]
    fn an_item_says_when_it_changed_even_before_1970() {
        let folder = tempdir().expect("a folder");
        let touched = |name: &str, at| {
            File::create(folder.path().join(name))
                .and_then(|file| file.set_modified(at))
                .expect("a dated file");
        };
        touched("new", UNIX_EPOCH + Duration::from_millis(1_500));
        touched("old", UNIX_EPOCH - Duration::from_millis(1_500));

        let mut times: Vec<_> = list(folder.path())
            .expect("the folder lists")
            .items
            .into_iter()
            .map(|item| (item.name, item.modified_ms))
            .collect();
        times.sort();
        assert_eq!(
            times,
            vec![("new".into(), Some(1_500)), ("old".into(), Some(-1_500))]
        );
    }

    #[test]
    fn a_name_no_message_can_carry_is_counted() {
        let folder = tempdir().expect("a folder");
        write(folder.path().join(OsStr::from_bytes(b"caf\xe9")), "").expect("a file");
        write(folder.path().join("tea"), "").expect("a file");

        let listing = list(folder.path()).expect("the folder lists");
        assert_eq!(listing.unnamed, 1);
        assert_eq!(listing.items.len(), 1);
    }

    #[test]
    fn an_item_that_cannot_be_read_hides_no_other() {
        let folder = tempdir().expect("a folder");
        write(folder.path().join("a"), "hello").expect("a file");
        create_dir(folder.path().join("b")).expect("a folder");
        let reached = |mode| {
            fs::set_permissions(folder.path(), fs::Permissions::from_mode(mode)).expect("a mode");
        };
        // Its names can be read, and nothing about them.
        reached(0o400);
        let items = listed(folder.path());
        reached(0o700);
        // Root reads everything.
        if !getuid().is_root() {
            assert_eq!(
                items,
                vec![
                    item("a", ItemKind::File, false, 0),
                    item("b", ItemKind::Folder, false, 0),
                ]
            );
        }
    }

    #[test]
    fn a_missing_folder_is_an_error() {
        let folder = tempdir().expect("a folder");
        let why = list(&folder.path().join("gone")).expect_err("nothing to list");
        assert_eq!(why.kind(), ErrorKind::NotFound);
    }
}
