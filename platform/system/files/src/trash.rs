//! The trash, as the freedesktop.org spec keeps it, so every file manager
//! shares it
//! (<https://specifications.freedesktop.org/trash-spec/latest/>). An item on
//! the home trash's drive goes there; one on another drive goes to the trash
//! at the top of its own, so trashing never copies.

use std::ffi::{OsStr, OsString};
use std::fs::{self, DirBuilder, OpenOptions};
use std::io::{Error, ErrorKind, Result, Write as _};
use std::os::unix::fs::{DirBuilderExt as _, MetadataExt as _};
use std::path::{Component, Path, PathBuf};

use domicile_host::uri::{percent_decoded, percent_encoded, PATH};

use crate::listing::{list, Listing};
use crate::mounts::holds_a_mount;
use crate::patience::Patience;
use crate::removing::remove;
use crate::rename::move_to_free;
use crate::trouble::FilesError;
use crate::wire::TrashedItem;

/// The longest name kept from a trashed item, which leaves room for a number
/// and `.trashinfo` in the 255 bytes a name can have.
const LONGEST_NAME: usize = 230;

/// The mode bit that lets each user of a shared folder remove only their own.
const STICKY: u32 = 0o1000;

/// Every trash of this user's.
pub struct Trashes {
    /// `$XDG_DATA_HOME/Trash`.
    pub home: PathBuf,
    pub uid: u32,
    /// Where drives are mounted.
    pub mounts: Vec<PathBuf>,
    /// The drive the item at a path is on.
    pub device_of: fn(&Path) -> Result<u64>,
}

/// What the trashes hold.
#[derive(Debug, PartialEq)]
pub struct InTheTrash {
    pub items: Vec<TrashedItem>,
    /// How many more items have names that are not UTF-8.
    pub unnamed: u32,
    /// The folders the items are in, which exist.
    pub folders: Vec<PathBuf>,
}

/// The drive the item at `path` is on, or a link itself is on.
pub fn device_of(path: &Path) -> Result<u64> {
    fs::symlink_metadata(path).map(|item| item.dev())
}

impl Trashes {
    /// Puts the item at `path` in the trash and says where it is now. `at` is
    /// the local time, as `2026-12-22T21:30:00`.
    pub fn put(&self, path: &Path, at: &str) -> std::result::Result<PathBuf, FilesError> {
        let item = self.free_to_go(path)?;
        let device = (self.device_of)(&item)?;
        if device == (self.device_of)(existing(&self.home)?)? {
            make_folders(&self.home)?;
            match put_in(&self.home, &item, &info_of(path, at)) {
                // A folder of the drive mounted by itself is as another drive.
                Err(why) if why.kind() == ErrorKind::CrossesDevices => {}
                put => return Ok(put?),
            }
        }
        let top = self.top_of(&item, device).map_err(FilesError::NoTrash)?;
        let trash = self.make_at(top).map_err(FilesError::NoTrash)?;
        let was = item.strip_prefix(top).expect("the item is under it");
        Ok(put_in(&trash, &item, &info_of(was, at))?)
    }

    /// What every trash holds. Another drive's that cannot be read is left
    /// out.
    pub fn list(&self) -> Result<InTheTrash> {
        let mut found = InTheTrash {
            items: Vec::new(),
            unnamed: 0,
            folders: Vec::new(),
        };
        for trash in self.all() {
            let files = trash.path.join("files");
            let Listing { items, unnamed } = match list(&files) {
                Ok(listing) => listing,
                Err(why) if why.kind() == ErrorKind::NotFound || trash.top.is_some() => continue,
                Err(why) => return Err(why),
            };
            // A message can carry no path that is not UTF-8.
            if files.to_str().is_none() {
                found.unnamed += unnamed + u32::try_from(items.len()).unwrap_or(u32::MAX);
                continue;
            }
            found.unnamed += unnamed;
            found.items.extend(items.into_iter().map(|item| {
                let info = trash.info(OsStr::new(&item.name));
                TrashedItem {
                    path: files.join(&item.name),
                    was: info.as_ref().and_then(|info| trash.was(info)),
                    deleted: info.as_ref().and_then(|info| value(info, "DeletionDate")),
                    item,
                }
            }));
            found.folders.push(files);
        }
        Ok(found)
    }

    /// Moves a trashed item back to where it was, making its folder again if
    /// need be, and says where that is. Fails with `AlreadyExists` when
    /// something else is there.
    pub fn put_back(&self, item: &Path) -> std::result::Result<PathBuf, FilesError> {
        let (trash, name) = self.holding(item).ok_or(FilesError::NotTrashed)?;
        let was = trash
            .info(name)
            .and_then(|info| trash.was(&info))
            .ok_or(FilesError::NotTrashed)?;
        if let Some(folder) = was.parent() {
            fs::create_dir_all(folder)?;
        }
        move_to_free(item, &was)?;
        fs::remove_file(trash.info_file(name))?;
        Ok(was)
    }

    /// Deletes an item forever, in the trash or not. Refuses one that holds
    /// a mounted drive or this user's trash.
    pub fn delete(&self, path: &Path) -> std::result::Result<(), FilesError> {
        self.delete_at(path, path)
    }

    /// As [`Trashes::delete`], of what `path` led to before: `item`, reached
    /// through no link.
    pub fn delete_at(&self, item: &Path, path: &Path) -> std::result::Result<(), FilesError> {
        remove(&self.free_to_go(item)?)?;
        match self.holding(path) {
            Some((trash, name)) => match fs::remove_file(trash.info_file(name)) {
                Err(why) if why.kind() == ErrorKind::NotFound => Ok(()),
                deleted => Ok(deleted?),
            },
            None => Ok(()),
        }
    }

    /// `path`, reached through no link, unless a drive is mounted in it or it
    /// holds the home trash.
    pub fn free_to_go(&self, path: &Path) -> std::result::Result<PathBuf, FilesError> {
        let item = without_links(path)?;
        let home_trash = existing(&self.home)?.canonicalize()?;
        if holds_a_mount(&item, &self.mounts) || home_trash.starts_with(&item) {
            Err(FilesError::InUse)
        } else {
            Ok(item)
        }
    }

    /// Where the drive `device`, which `item` is on, is mounted.
    fn top_of(&self, item: &Path, device: u64) -> Result<&Path> {
        let top = self
            .mounts
            .iter()
            .filter(|mount| item.starts_with(mount))
            .max_by_key(|mount| mount.as_os_str().len());
        match top {
            Some(top) if (self.device_of)(top)? == device => Ok(top),
            _ => Err(Error::other("the item is on a drive mounted nowhere")),
        }
    }

    /// The trash of the drive mounted at `top`, made if missing: in the one
    /// an administrator shares if it can be, or else this user's own.
    fn make_at(&self, top: &Path) -> Result<PathBuf> {
        let shared = top.join(".Trash");
        let own = self.own_at(top);
        if fs::symlink_metadata(&shared)
            .is_ok_and(|found| found.is_dir() && found.mode() & STICKY != 0)
        {
            self.made(shared.join(self.uid.to_string()))
                .or_else(|_| self.made(own))
        } else {
            self.made(own)
        }
    }

    /// The trash at `trash`, made if missing.
    fn made(&self, trash: PathBuf) -> Result<PathBuf> {
        match private().create(&trash) {
            Err(why) if why.kind() == ErrorKind::AlreadyExists => {}
            made => made?,
        }
        if self.is_own(&trash) {
            make_folders(&trash)?;
            Ok(trash)
        } else {
            Err(Error::other(format!(
                "{} is not this user's own folder",
                trash.display()
            )))
        }
    }

    fn own_at(&self, top: &Path) -> PathBuf {
        top.join(format!(".Trash-{}", self.uid))
    }

    /// Whether `trash` is a folder of this user's, not a link: another user
    /// of the drive could have made it to see what is thrown away.
    fn is_own(&self, trash: &Path) -> bool {
        is_folder_of(trash, self.uid)
    }

    /// Every trash there is: the home's, then those of the mounted drives that
    /// answer.
    fn all(&self) -> impl Iterator<Item = Trash> + '_ {
        let uid = self.uid;
        let mut patience = Patience::default();
        self.places().filter(move |trash| {
            trash.top.is_none()
                || patience.look(&trash.path, move |path| is_folder_of(path, uid)) == Some(true)
        })
    }

    /// Where every trash is, if it is there: only looking says.
    fn places(&self) -> impl Iterator<Item = Trash> + '_ {
        let home = Trash {
            path: self.home.clone(),
            top: None,
        };
        let drives = self.mounts.iter().flat_map(|top| {
            [
                top.join(".Trash").join(self.uid.to_string()),
                self.own_at(top),
            ]
            .map(|path| Trash {
                path,
                top: Some(top.clone()),
            })
        });
        std::iter::once(home).chain(drives)
    }

    /// The trash `item` is directly in, and its name there.
    fn holding<'a>(&self, item: &'a Path) -> Option<(Trash, &'a OsStr)> {
        let files = item.parent()?;
        let trash = self
            .places()
            .find(|trash| trash.path.join("files") == files)
            .filter(|trash| trash.top.is_none() || self.is_own(&trash.path))?;
        Some((trash, item.file_name()?))
    }
}

fn is_folder_of(path: &Path, uid: u32) -> bool {
    fs::symlink_metadata(path).is_ok_and(|found| found.is_dir() && found.uid() == uid)
}

/// `path`, reached through no link. It can be one itself.
pub fn without_links(path: &Path) -> Result<PathBuf> {
    match (path.parent(), path.file_name()) {
        (Some(folder), Some(name)) => Ok(folder.canonicalize()?.join(name)),
        _ => path.canonicalize(),
    }
}

/// One trash folder.
struct Trash {
    path: PathBuf,
    /// Where its drive is mounted, but for the home trash.
    top: Option<PathBuf>,
}

impl Trash {
    fn info_file(&self, name: &OsStr) -> PathBuf {
        info_file(&self.path, name)
    }

    /// What the trash says of its item `name`, if it says anything.
    fn info(&self, name: &OsStr) -> Option<String> {
        let info = fs::read(self.info_file(name)).ok()?;
        Some(String::from_utf8_lossy(&info).into_owned())
    }

    /// Where `info` says its item was, if a message can carry that. A drive's
    /// trash says it from the drive's top, and nowhere outside it.
    fn was(&self, info: &str) -> Option<PathBuf> {
        let said = value(info, "Path")?;
        let was = PathBuf::from(String::from_utf8(percent_decoded(&said)).ok()?);
        match &self.top {
            None => was.is_absolute().then_some(was),
            Some(top) => {
                let inside = was.file_name().is_some()
                    && was
                        .components()
                        .all(|part| matches!(part, Component::Normal(_)));
                inside.then(|| top.join(was))
            }
        }
    }
}

/// `info`'s value for `key`.
fn value(info: &str, key: &str) -> Option<String> {
    info.lines()
        .find_map(|line| line.strip_prefix(key)?.strip_prefix('='))
        .map(str::to_string)
}

/// What a trash says of an item that was at `was` until `at`.
fn info_of(was: &Path, at: &str) -> String {
    format!(
        "[Trash Info]\nPath={}\nDeletionDate={at}\n",
        percent_encoded(&was.to_string_lossy(), PATH)
    )
}

fn info_file(trash: &Path, name: &OsStr) -> PathBuf {
    let mut file = name.to_os_string();
    file.push(".trashinfo");
    trash.join("info").join(file)
}

/// Moves `item` into `trash` under a name free there, with `info` beside it.
fn put_in(trash: &Path, item: &Path, info: &str) -> Result<PathBuf> {
    let name = item.file_name().expect("an item has a name");
    let name = shortened(&name.to_string_lossy()).to_string();
    let mut copy = 1;
    loop {
        let name = OsString::from(match copy {
            1 => name.clone(),
            _ => format!("{name}.{copy}"),
        });
        let info_file = info_file(trash, &name);
        let to = trash.join("files").join(&name);
        match put_as(item, &to, &info_file, info) {
            Err(why) if why.kind() == ErrorKind::AlreadyExists => copy += 1,
            put => return put.map(|()| to),
        }
    }
}

/// Moves `item` to `to`, with `info` in `info_file`. Creating that claims the
/// name, so no other file manager takes it meanwhile.
fn put_as(item: &Path, to: &Path, info_file: &Path, info: &str) -> Result<()> {
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(info_file)?;
    let put = file
        .write_all(info.as_bytes())
        .and_then(|()| move_to_free(item, to));
    if put.is_err() {
        // It names an item that never came.
        fs::remove_file(info_file)?;
    }
    put
}

/// The start of `name` that fits in [`LONGEST_NAME`] bytes.
fn shortened(name: &str) -> &str {
    &name[..name.floor_char_boundary(LONGEST_NAME)]
}

/// Makes `trash`'s own folders, and `trash`, for this user alone.
fn make_folders(trash: &Path) -> Result<()> {
    for folder in ["files", "info"] {
        private().recursive(true).create(trash.join(folder))?;
    }
    Ok(())
}

fn private() -> DirBuilder {
    let mut builder = DirBuilder::new();
    builder.mode(0o700);
    builder
}

/// `path`, or the nearest folder above it that exists.
fn existing(path: &Path) -> Result<&Path> {
    path.ancestors()
        .find(|path| path.exists())
        .ok_or_else(|| ErrorKind::NotFound.into())
}

#[cfg(test)]
mod tests {
    use std::fs::{create_dir_all, read_to_string, set_permissions, write, Permissions};
    use std::os::unix::fs::{symlink, PermissionsExt as _};

    use tempfile::{tempdir, TempDir};

    use super::*;
    use crate::wire::Trouble;

    const NOW: &str = "2026-12-22T21:30:00";

    /// A computer with a home and a USB stick, both in one folder.
    struct Computer {
        root: TempDir,
        trashes: Trashes,
    }

    /// Everything under `usb` is on one drive and the rest on another.
    fn two_drives(path: &Path) -> Result<u64> {
        fs::symlink_metadata(path)?;
        Ok(u64::from(path.iter().any(|part| part == "usb")))
    }

    fn computer() -> Computer {
        let root = tempdir().expect("a folder");
        let at = |name: &str| root.path().join(name);
        create_dir_all(at("home")).expect("a folder");
        create_dir_all(at("usb")).expect("a folder");
        let trashes = Trashes {
            home: at("home/.local/share/Trash"),
            uid: rustix::process::getuid().as_raw(),
            mounts: vec!["/".into(), at("usb")],
            device_of: two_drives,
        };
        Computer { root, trashes }
    }

    impl Computer {
        fn at(&self, name: &str) -> PathBuf {
            self.root.path().join(name)
        }

        fn file(&self, name: &str) -> PathBuf {
            let path = self.at(name);
            create_dir_all(path.parent().expect("a folder")).expect("a folder");
            write(&path, name).expect("a file");
            path
        }

        fn trashed(&self, name: &str) -> PathBuf {
            self.trashes
                .put(&self.file(name), NOW)
                .expect("it can be trashed")
        }

        /// Where each trashed item was, and when it was trashed.
        fn listed(&self) -> Vec<(Option<PathBuf>, Option<String>)> {
            let mut items: Vec<_> = self
                .trashes
                .list()
                .expect("the trash lists")
                .items
                .into_iter()
                .map(|item| (item.was, item.deleted))
                .collect();
            items.sort();
            items
        }

        fn own_trash(&self) -> PathBuf {
            self.at(&format!("usb/.Trash-{}", self.trashes.uid))
        }
    }

    #[test]
    fn an_item_from_the_homes_drive_goes_to_the_home_trash() {
        let computer = computer();
        let trashed = computer.trashed("home/Notes & é.txt");
        assert_eq!(trashed, computer.trashes.home.join("files/Notes & é.txt"));
        assert_eq!(
            read_to_string(&trashed).expect("it moved"),
            "home/Notes & é.txt"
        );
        assert_eq!(
            read_to_string(computer.trashes.home.join("info/Notes & é.txt.trashinfo"))
                .expect("its info"),
            format!(
                "[Trash Info]\nPath={}/home/Notes%20%26%20%C3%A9.txt\nDeletionDate={NOW}\n",
                computer.root.path().display()
            )
        );
        assert_eq!(
            computer.listed(),
            vec![(Some(computer.at("home/Notes & é.txt")), Some(NOW.into()))]
        );
    }

    #[test]
    fn an_item_from_another_drive_stays_on_it() {
        let computer = computer();
        let trashed = computer.trashed("usb/deep/a");
        assert_eq!(trashed, computer.own_trash().join("files/a"));
        assert!(
            read_to_string(computer.own_trash().join("info/a.trashinfo"))
                .expect("its info")
                .contains("\nPath=deep/a\n")
        );
        assert_eq!(
            computer.listed(),
            vec![(Some(computer.at("usb/deep/a")), Some(NOW.into()))]
        );
        assert_eq!(
            computer.trashes.list().expect("the trash lists").folders,
            vec![computer.own_trash().join("files")]
        );
    }

    #[test]
    fn a_drives_shared_trash_is_used_only_when_it_is_safe() {
        let computer = computer();
        let shared = computer.at("usb/.Trash");
        create_dir_all(&shared).expect("a folder");
        set_permissions(&shared, Permissions::from_mode(0o777)).expect("open to all");
        assert!(computer.trashed("usb/a").starts_with(computer.own_trash()));

        set_permissions(&shared, Permissions::from_mode(0o1777)).expect("sticky");
        let mine = shared.join(computer.trashes.uid.to_string());
        assert!(computer.trashed("usb/b").starts_with(&mine));
        assert_eq!(computer.listed().len(), 2);
    }

    #[test]
    fn a_trash_that_leads_elsewhere_is_not_used() {
        let computer = computer();
        create_dir_all(computer.at("elsewhere/files")).expect("a folder");
        symlink(computer.at("elsewhere"), computer.own_trash()).expect("a link");
        let why = computer
            .trashes
            .put(&computer.file("usb/a"), NOW)
            .expect_err("no safe trash");
        assert_eq!(why.trouble(), Trouble::NoTrash);
        assert!(computer.at("usb/a").exists());
    }

    #[test]
    fn a_drive_mounted_out_of_sight_has_no_trash() {
        let mut computer = computer();
        computer.trashes.mounts = vec!["/".into()];
        let why = computer
            .trashes
            .put(&computer.file("usb/a"), NOW)
            .expect_err("nowhere the trash would list");
        assert_eq!(why.trouble(), Trouble::NoTrash);
    }

    /// As a folder mounted from elsewhere on the home's drive is: nothing can
    /// be renamed out of it. `/dev/shm` stands in for one.
    #[test]
    fn a_drive_whose_shared_trash_cannot_be_used_has_one_of_the_users() {
        let computer = computer();
        // Where this user's folder in the shared one would be.
        computer.file(&format!("usb/.Trash/{}", computer.trashes.uid));
        set_permissions(computer.at("usb/.Trash"), Permissions::from_mode(0o1777)).expect("a mode");
        let trashed = computer.trashed("usb/photo.jpg");
        assert_eq!(trashed, computer.own_trash().join("files/photo.jpg"));
    }

    #[test]
    fn an_item_that_cannot_reach_the_home_trash_goes_in_one_beside_it() {
        let mut computer = computer();
        let mounted = tempfile::tempdir_in("/dev/shm").expect("another drive");
        computer.trashes.mounts.push(mounted.path().to_path_buf());
        computer.trashes.device_of = |_| Ok(1);
        let item = mounted.path().join("a");
        write(&item, "a").expect("a file");

        let trashed = computer.trashes.put(&item, NOW).expect("it has a trash");
        assert!(trashed.starts_with(mounted.path()));
        assert_eq!(
            computer.listed(),
            vec![(Some(item.clone()), Some(NOW.into()))]
        );
        assert_eq!(
            computer.trashes.put_back(&trashed).expect("it goes back"),
            item
        );
    }

    #[test]
    fn two_items_of_one_name_both_fit() {
        let computer = computer();
        let first = computer.trashed("home/a/x");
        // One another file manager left without its info.
        write(computer.trashes.home.join("files/x.2"), "").expect("a file");
        let second = computer.trashed("home/b/x");
        assert_eq!(read_to_string(first).expect("kept"), "home/a/x");
        assert_eq!(read_to_string(&second).expect("kept"), "home/b/x");
        assert_eq!(second.file_name(), Some(OsStr::new("x.3")));
        assert!(!computer.trashes.home.join("info/x.2.trashinfo").exists());
    }

    #[test]
    fn the_longest_name_fits_and_comes_back_whole() {
        let computer = computer();
        let name = format!("home/{}", "é".repeat(127));
        let trashed = computer.trashed(&name);
        assert_eq!(
            computer.trashes.put_back(&trashed).expect("it comes back"),
            computer.at(&name)
        );
    }

    #[test]
    fn an_item_that_cannot_be_trashed_leaves_nothing_behind() {
        let computer = computer();
        for name in ["home/gone", "home"] {
            computer
                .trashes
                .put(&computer.at(name), NOW)
                .expect_err("it is not there, or holds the trash");
        }
        assert_eq!(computer.listed(), vec![]);
        let infos = fs::read_dir(computer.trashes.home.join("info")).map_or(0, Iterator::count);
        assert_eq!(infos, 0);
    }

    #[test]
    fn an_item_goes_back_even_when_its_folder_is_gone() {
        let computer = computer();
        for name in ["home/deep/a", "usb/deep/a"] {
            let trashed = computer.trashed(name);
            fs::remove_dir(computer.at(name).with_file_name("")).expect("an empty folder");
            assert_eq!(
                computer.trashes.put_back(&trashed).expect("it goes back"),
                computer.at(name)
            );
            assert_eq!(read_to_string(computer.at(name)).expect("it is back"), name);
        }
        assert_eq!(computer.listed(), vec![]);
    }

    #[test]
    fn an_item_does_not_go_back_over_another() {
        let computer = computer();
        let trashed = computer.trashed("home/a");
        write(computer.at("home/a"), "new").expect("a file");
        let why = computer.trashes.put_back(&trashed).expect_err("taken");
        assert_eq!(why.trouble(), Trouble::Taken);
        assert_eq!(computer.listed().len(), 1);
    }

    /// A stick could say its item was in the home, such as `.bashrc`.
    #[test]
    fn a_drive_puts_nothing_back_outside_itself() {
        let computer = computer();
        let trashed = computer.trashed("usb/a");
        let info = computer.own_trash().join("info/a.trashinfo");
        for elsewhere in ["../home/a", "/home/a", "%2E%2E/home/a", ""] {
            write(&info, format!("[Trash Info]\nPath={elsewhere}\n")).expect("an info");
            assert_eq!(computer.listed(), vec![(None, None)], "{elsewhere:?}");
            let why = computer.trashes.put_back(&trashed).expect_err("outside");
            assert_eq!(why.trouble(), Trouble::Missing);
        }
    }

    #[test]
    fn only_a_trashed_item_goes_back() {
        let computer = computer();
        let why = computer
            .trashes
            .put_back(&computer.file("home/files/a"))
            .expect_err("not in the trash");
        assert_eq!(why.trouble(), Trouble::Missing);
    }

    #[test]
    fn a_deleted_item_is_gone_with_its_info() {
        let computer = computer();
        let trashed = computer.trashed("home/a");
        computer.trashes.delete(&trashed).expect("it deletes");
        assert!(!trashed.exists());
        assert!(!computer.trashes.home.join("info/a.trashinfo").exists());
    }

    #[test]
    fn a_folder_its_owner_locked_deletes_and_a_links_target_stays() {
        let computer = computer();
        let kept = computer.file("home/kept/a");
        computer.file("home/locked/deep/a");
        let locked = computer.at("home/locked");
        symlink(computer.at("home/kept"), locked.join("link")).expect("a link");
        for folder in [locked.join("deep"), locked.clone()] {
            set_permissions(folder, Permissions::from_mode(0o500)).expect("locked");
        }
        computer.trashes.delete(&locked).expect("it deletes");
        assert!(!locked.exists());
        assert!(kept.exists());
    }

    #[test]
    fn a_mounted_drive_and_the_trash_itself_are_not_deleted() {
        let computer = computer();
        let kept = computer.file("usb/a");
        create_dir_all(&computer.trashes.home).expect("a folder");
        for path in ["usb", "", "home"] {
            let why = computer
                .trashes
                .delete(&computer.at(path))
                .expect_err("it holds more than files");
            assert_eq!(why.trouble(), Trouble::InUse, "{path:?}");
        }
        assert!(kept.exists());
        assert!(computer.trashes.home.exists());
    }
}
