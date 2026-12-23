//! What a folder holds.

use std::fs::{self, Metadata};
use std::io::{ErrorKind, Result};
use std::path::Path;
use std::time::{Duration, UNIX_EPOCH};

use crate::wire::{Item, ItemKind};

/// What a folder holds: the items, and how many more have names that are not
/// UTF-8.
#[derive(Debug, PartialEq)]
pub struct Listing {
    pub items: Vec<Item>,
    pub unnamed: u32,
}

/// Lists `folder`, one level deep. An item deleted meanwhile is left out.
pub fn list(folder: &Path) -> Result<Listing> {
    let mut listing = Listing {
        items: Vec::new(),
        unnamed: 0,
    };
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        match entry.file_name().into_string() {
            Ok(name) => match item(name, &entry.path()) {
                Ok(item) => listing.items.push(item),
                Err(why) if why.kind() == ErrorKind::NotFound => {}
                Err(why) => return Err(why),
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
    use std::os::unix::fs::symlink;
    use std::os::unix::net::UnixListener;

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
    fn a_missing_folder_is_an_error() {
        let folder = tempdir().expect("a folder");
        let why = list(&folder.path().join("gone")).expect_err("nothing to list");
        assert_eq!(why.kind(), ErrorKind::NotFound);
    }
}
