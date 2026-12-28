//! Moves and copies items into a folder.

use std::ffi::OsStr;
use std::fs::{self, File};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use rustix::fs::{access, syncfs, Access};

use crate::copying::{copy, measure, Going};
use crate::free_name::names;
use crate::partial::{sweep, Partial};
use crate::rename::move_to_free;
use crate::trash::{without_links, Trashes};
use crate::trouble::FilesError;
use crate::wire::{Clash, Failure, Move};

/// Whether a transfer leaves the items where they were too.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Manner {
    Move,
    Copy,
}

/// What a transfer came to.
#[derive(Debug, Default, PartialEq)]
pub struct Transferred {
    pub moved: Vec<Move>,
    /// What was in the way, now in the trash.
    pub replaced: Vec<Move>,
    pub failed: Vec<Failure>,
}

/// Puts each of `paths` into the folder `into`, one after another. One that
/// fails stops no other.
///
/// A move within a drive is a rename. One to another drive copies, then
/// deletes the original once the copy is on the drive. A copy gets its name
/// only when it is whole. `going` hears the bytes copied of the total and
/// says whether to go on.
pub fn transfer(
    manner: Manner,
    paths: &[PathBuf],
    into: &Path,
    clash: &Clash,
    trashes: &Trashes,
    going: &mut dyn FnMut(u64, u64) -> bool,
) -> Transferred {
    let mut done = Transferred::default();
    let mut to_copy = Vec::new();
    for path in paths {
        let job = Job {
            manner,
            path,
            into,
            clash,
            trashes,
        };
        match job.start(&mut done) {
            Ok(Started::There(to)) => done.moved.push(job.went(to)),
            Ok(Started::ToCopy(item)) => {
                let bytes = measure(&item);
                to_copy.push((job, item, bytes));
            }
            Err(why) => done.failed.push(why.about(path.clone())),
        }
    }

    let total = to_copy.iter().map(|(_, _, bytes)| bytes).sum();
    let mut before = 0;
    if !to_copy.is_empty() {
        sweep(into);
    }
    let mut goes_on = to_copy.is_empty() || going(0, total);
    for (job, item, bytes) in to_copy {
        let copied = if goes_on {
            let mut copied = before;
            job.copy(&item, &mut done, &mut |more| {
                copied += more;
                goes_on = going(copied, total);
                goes_on
            })
        } else {
            Err(FilesError::Canceled)
        };
        match copied {
            Ok(()) => {}
            Err(why) => done.failed.push(why.about(job.path.to_path_buf())),
        }
        before += bytes;
    }
    done
}

/// One item to move or copy.
struct Job<'a> {
    manner: Manner,
    path: &'a Path,
    into: &'a Path,
    clash: &'a Clash,
    trashes: &'a Trashes,
}

enum Started {
    There(PathBuf),
    /// It takes a copy to get there, of the item here, reached through no link.
    ToCopy(PathBuf),
}

impl Job<'_> {
    fn went(&self, to: PathBuf) -> Move {
        Move {
            from: self.path.to_path_buf(),
            to,
        }
    }

    /// Checks that the item can go, and moves it if that takes no copy.
    fn start(&self, done: &mut Transferred) -> Result<Started, FilesError> {
        let item = match self.manner {
            Manner::Move => self.trashes.free_to_go(self.path)?,
            Manner::Copy => without_links(self.path)?,
        };
        let into = self.into.canonicalize()?;
        let to = into.join(self.name());
        let replaces_its_folder =
            matches!(self.clash, Clash::Replace { .. }) && item != to && item.starts_with(&to);
        if into.starts_with(&item) || replaces_its_folder {
            return Err(FilesError::IntoItself);
        }
        match self.manner {
            Manner::Copy => Ok(Started::ToCopy(item)),
            Manner::Move if item == to => Ok(Started::There(self.path.to_path_buf())),
            Manner::Move => match self.settle(&item, self.clash, done) {
                Err(FilesError::Io(why)) if why.kind() == ErrorKind::CrossesDevices => {
                    // Copying it takes long, for nothing if it can't leave.
                    let folder = item.parent().unwrap_or(Path::new("/"));
                    access(folder, Access::WRITE_OK | Access::EXEC_OK)
                        .map_err(std::io::Error::from)?;
                    Ok(Started::ToCopy(item))
                }
                settled => settled.map(Started::There),
            },
        }
    }

    /// Copies `item`, and for a move deletes it: by the time it is copied, the
    /// path given can lead to another. `done` hears where it is, or what in it
    /// kept it from moving.
    fn copy(
        &self,
        item: &Path,
        done: &mut Transferred,
        going: &mut Going<'_>,
    ) -> Result<(), FilesError> {
        let to = self.into.join(self.name());
        // Beside the original, it would replace what it is a copy of.
        let beside = item == without_links(&to)?;
        let clash = if beside { &Clash::KeepBoth } else { self.clash };
        if *clash == Clash::Refuse && fs::symlink_metadata(&to).is_ok() {
            return Err(std::io::Error::from(ErrorKind::AlreadyExists).into());
        }

        // Hidden until it is whole.
        let partial = Partial::made_in(self.into)?;
        let mut copied = copy(item, &partial.path, going)?;
        let moves = self.manner == Manner::Move;
        if moves && copied.left_out.is_empty() {
            // This can take minutes too.
            self.sync()?;
            copied.left_out = copied.missed(item)?;
        }
        let whole = copied.left_out.is_empty();
        let left_out = copied.left_out.into_iter();
        done.failed
            .extend(left_out.map(|(path, why)| why.about(path)));
        if moves && !whole {
            return Ok(());
        }
        let to = self.settle(&partial.path, clash, done)?;
        // It is there even when the original can't be deleted.
        done.moved.push(self.went(to));
        if moves {
            // A drive pulled out next still has it, by its name.
            self.sync()?;
            self.trashes.delete_at(item, self.path)?;
        }
        Ok(())
    }

    /// Waits until the drive it goes to has all it was given.
    fn sync(&self) -> std::io::Result<()> {
        Ok(syncfs(File::open(self.into)?)?)
    }

    /// Moves `item` into the folder under the name it gets there.
    fn settle(
        &self,
        item: &Path,
        clash: &Clash,
        done: &mut Transferred,
    ) -> Result<PathBuf, FilesError> {
        let name = self.name();
        let to = self.into.join(name);
        match clash {
            Clash::Refuse => {
                move_to_free(item, &to)?;
                Ok(to)
            }
            Clash::KeepBoth => keep_both(item, self.into, &name.to_string_lossy()),
            Clash::Replace { at } => {
                match move_to_free(item, &to) {
                    // What it would replace came with it.
                    Err(why)
                        if why.kind() == ErrorKind::AlreadyExists
                            && done.moved.iter().any(|moved| moved.to == to) =>
                    {
                        keep_both(item, self.into, &name.to_string_lossy())
                    }
                    Err(why) if why.kind() == ErrorKind::AlreadyExists => {
                        let trashed = self.trashes.put(&to, at)?;
                        let moved = move_to_free(item, &to);
                        // One that can't be put back is told as replaced, so
                        // that Undo has it.
                        if moved.is_ok() || self.trashes.put_back(&trashed).is_err() {
                            done.replaced.push(Move {
                                from: to.clone(),
                                to: trashed,
                            });
                        }
                        Ok(moved.map(|()| to)?)
                    }
                    moved => Ok(moved.map(|()| to)?),
                }
            }
        }
    }

    fn name(&self) -> &OsStr {
        self.path.file_name().unwrap_or_default()
    }
}

/// Moves `item` into the folder `into` as `name`, or by another name when
/// something there has it.
pub fn keep_both(item: &Path, into: &Path, name: &str) -> Result<PathBuf, FilesError> {
    let folder = fs::symlink_metadata(item)?.is_dir();
    for name in names(name, folder) {
        let to = into.join(name);
        match move_to_free(item, &to) {
            Err(why) if why.kind() == ErrorKind::AlreadyExists => {}
            moved => return Ok(moved.map(|()| to)?),
        }
    }
    unreachable!("there is always another name")
}

#[cfg(test)]
mod tests {
    use std::fs::{create_dir, read_dir, read_to_string, set_permissions, write, Permissions};
    use std::ops::Deref;
    use std::os::unix::fs::{symlink, PermissionsExt as _};
    use std::os::unix::net::UnixListener;
    use std::time::SystemTime;

    use rustix::process::getuid;

    use super::*;
    use crate::test_folder::Folder;
    use crate::trash::device_of;
    use crate::wire::Trouble;

    struct Desk {
        folder: Folder,
        trashes: Trashes,
    }

    /// Folders `a` and `b`, each with a file `x` that says where it is.
    fn desk() -> Desk {
        let folder = Folder::new();
        let trashes = Trashes {
            home: folder.at("Trash"),
            uid: rustix::process::getuid().as_raw(),
            mounts: vec!["/".into()],
            device_of,
        };
        let desk = Desk { folder, trashes };
        desk.file("a/x");
        desk.file("b/x");
        desk
    }

    impl Deref for Desk {
        type Target = Folder;

        fn deref(&self) -> &Folder {
            &self.folder
        }
    }

    impl Desk {
        fn transfer(
            &self,
            manner: Manner,
            paths: &[&str],
            into: &str,
            clash: Clash,
        ) -> Transferred {
            let paths: Vec<_> = paths.iter().map(|path| self.at(path)).collect();
            transfer(
                manner,
                &paths,
                &self.at(into),
                &clash,
                &self.trashes,
                &mut |_, _| true,
            )
        }

        fn went(&self, from: &str, to: &str) -> Move {
            Move {
                from: self.at(from),
                to: self.at(to),
            }
        }
    }

    fn troubles(transferred: &Transferred) -> Vec<Trouble> {
        transferred
            .failed
            .iter()
            .map(|failure| failure.trouble)
            .collect()
    }

    fn replace() -> Clash {
        Clash::Replace {
            at: "2026-12-22T21:30:00".into(),
        }
    }

    #[test]
    fn a_move_takes_the_item_and_a_copy_leaves_it() {
        for (manner, left) in [(Manner::Move, None), (Manner::Copy, Some("a/y"))] {
            let desk = desk();
            desk.file("a/y");
            let done = desk.transfer(manner, &["a/y"], "b", Clash::Refuse);
            assert_eq!(done.moved, vec![desk.went("a/y", "b/y")]);
            assert_eq!(done.failed, vec![]);
            assert_eq!(desk.says("a/y").as_deref(), left);
            assert_eq!(desk.says("b/y").as_deref(), Some("a/y"));
            assert_eq!(desk.names("b"), ["x", "y"]);
        }
    }

    #[test]
    fn a_taken_name_is_refused_and_the_rest_goes_on() {
        for manner in [Manner::Move, Manner::Copy] {
            let desk = desk();
            desk.file("a/y");
            let done = desk.transfer(manner, &["a/x", "a/y"], "b", Clash::Refuse);
            assert_eq!(done.moved, vec![desk.went("a/y", "b/y")]);
            assert_eq!(troubles(&done), vec![Trouble::Taken]);
            assert_eq!(done.failed[0].path, desk.at("a/x"));
            assert_eq!(desk.says("b/x").as_deref(), Some("b/x"));
        }
    }

    #[test]
    fn both_are_kept_under_a_new_name() {
        for manner in [Manner::Move, Manner::Copy] {
            let desk = desk();
            let done = desk.transfer(manner, &["a/x"], "b", Clash::KeepBoth);
            assert_eq!(done.moved, vec![desk.went("a/x", "b/x (2)")]);
            assert_eq!(desk.says("b/x").as_deref(), Some("b/x"));
            assert_eq!(desk.says("b/x (2)").as_deref(), Some("a/x"));
        }
    }

    #[test]
    fn what_is_replaced_goes_to_the_trash() {
        for manner in [Manner::Move, Manner::Copy] {
            let desk = desk();
            let done = desk.transfer(manner, &["a/x"], "b", replace());
            assert_eq!(done.moved, vec![desk.went("a/x", "b/x")]);
            assert_eq!(done.replaced, vec![desk.went("b/x", "Trash/files/x")]);
            assert_eq!(desk.says("b/x").as_deref(), Some("a/x"));
            assert_eq!(desk.says("Trash/files/x").as_deref(), Some("b/x"));
        }
    }

    /// What was in the way is back, not left in the trash.
    #[test]
    fn what_a_failed_move_would_replace_stays() {
        // Root changes any folder.
        if getuid().is_root() {
            return;
        }
        let desk = desk();
        let mode = |mode| {
            set_permissions(desk.at("a"), Permissions::from_mode(mode)).expect("a mode");
        };
        mode(0o500);
        let done = desk.transfer(Manner::Move, &["a/x"], "b", replace());
        mode(0o700);
        assert_eq!(troubles(&done), vec![Trouble::NotAllowed]);
        assert_eq!((done.moved, done.replaced), (vec![], vec![]));
        assert_eq!(desk.says("b/x").as_deref(), Some("b/x"));
        assert_eq!(desk.names("Trash/files"), Vec::<String>::new());
        assert_eq!(desk.names("Trash/info"), Vec::<String>::new());
    }

    /// Such as two photos of one name that a search found.
    #[test]
    fn items_of_one_name_do_not_replace_each_other() {
        for manner in [Manner::Move, Manner::Copy] {
            let desk = desk();
            desk.file("c/x");
            let done = desk.transfer(manner, &["a/x", "c/x"], "b", replace());
            assert_eq!(
                done.moved,
                vec![desk.went("a/x", "b/x"), desk.went("c/x", "b/x (2)")]
            );
            assert_eq!(done.replaced, vec![desk.went("b/x", "Trash/files/x")]);
            assert_eq!(desk.says("b/x").as_deref(), Some("a/x"));
            assert_eq!(desk.says("b/x (2)").as_deref(), Some("c/x"));
        }
    }

    #[test]
    fn a_copy_beside_the_original_gets_a_new_name_and_a_move_there_does_nothing() {
        for clash in [Clash::Refuse, Clash::KeepBoth, replace()] {
            let desk = desk();
            let done = desk.transfer(Manner::Move, &["a/x"], "a", clash.clone());
            assert_eq!(done.moved, vec![desk.went("a/x", "a/x")]);
            assert_eq!(desk.names("a"), ["x"]);
            let done = desk.transfer(Manner::Copy, &["a/x"], "a", clash);
            assert_eq!(done.moved, vec![desk.went("a/x", "a/x (2)")]);
            assert_eq!(done.replaced, vec![]);
            assert_eq!(desk.names("a"), ["x", "x (2)"]);
        }
    }

    #[test]
    fn a_folder_does_not_go_into_itself() {
        for manner in [Manner::Move, Manner::Copy] {
            let desk = desk();
            desk.file("a/deep/y");
            let done = desk.transfer(manner, &["a"], "a/deep", Clash::KeepBoth);
            assert_eq!(troubles(&done), vec![Trouble::IntoItself]);
            assert_eq!(desk.names("a/deep"), ["y"]);
        }
    }

    /// Replacing `a` with the `a` in it would throw both away.
    #[test]
    fn an_item_does_not_replace_the_folder_it_is_in() {
        for manner in [Manner::Move, Manner::Copy] {
            let desk = desk();
            desk.file("a/a");
            let done = desk.transfer(manner, &["a/a"], "", replace());
            assert_eq!(troubles(&done), vec![Trouble::IntoItself]);
            assert_eq!(desk.says("a/a").as_deref(), Some("a/a"));
        }
    }

    #[test]
    fn a_canceled_copy_leaves_nothing_of_itself() {
        let desk = desk();
        desk.file("a/y");
        desk.file("a/z");
        let mut told = Vec::new();
        let done = transfer(
            Manner::Copy,
            &[desk.at("a/y"), desk.at("a/z")],
            &desk.at("b"),
            &Clash::Refuse,
            &desk.trashes,
            &mut |done, total| {
                told.push((done, total));
                done < 6
            },
        );
        assert_eq!(done.moved, vec![desk.went("a/y", "b/y")]);
        assert_eq!(troubles(&done), vec![Trouble::Canceled]);
        assert_eq!(desk.names("b"), ["x", "y"]);
        assert_eq!(told, vec![(0, 6), (3, 6), (6, 6)]);
    }

    #[test]
    fn a_copy_of_empty_files_can_be_canceled() {
        let desk = desk();
        create_dir(desk.at("empty")).expect("a folder");
        for index in 0..5 {
            write(desk.at(&format!("empty/{index}")), "").expect("a file");
        }
        let mut asked = 0;
        let done = transfer(
            Manner::Copy,
            &[desk.at("empty")],
            &desk.at("b"),
            &Clash::Refuse,
            &desk.trashes,
            &mut |_, _| {
                asked += 1;
                asked < 3
            },
        );
        assert_eq!(troubles(&done), vec![Trouble::Canceled]);
        assert_eq!(desk.names("b"), ["x"]);
    }

    #[test]
    fn a_missing_folder_takes_nothing() {
        for manner in [Manner::Move, Manner::Copy] {
            let desk = desk();
            let done = desk.transfer(manner, &["a/x"], "gone", Clash::Refuse);
            assert_eq!(troubles(&done), vec![Trouble::Missing]);
            assert_eq!(desk.says("a/x").as_deref(), Some("a/x"));
        }
    }

    /// Deleting the original then would throw away what the copy has not.
    #[test]
    fn what_changes_while_it_goes_to_another_drive_stays() {
        type Change = fn(&Desk);
        let changes: [(&str, Change); 3] = [
            ("a/x", |desk| write(desk.at("a/x"), "more").expect("a file")),
            ("a/new", |desk| desk.file("a/new")),
            ("a/empty", |desk| {
                create_dir(desk.at("a/empty")).expect("a folder");
            }),
        ];
        for (changed, change) in changes {
            let desk = desk();
            let drive = tempfile::tempdir_in("/dev/shm").expect("another drive");
            let mut left = Some(change);
            let done = transfer(
                Manner::Move,
                &[desk.at("a")],
                drive.path(),
                &Clash::Refuse,
                &desk.trashes,
                &mut |done, _| {
                    if let Some(change) = left.take_if(|_| done > 0) {
                        change(&desk);
                    }
                    true
                },
            );
            assert_eq!(done.moved, vec![], "{changed}");
            assert_eq!(done.failed[0].path, desk.at(changed));
            assert!(desk.at(changed).exists());
            assert_eq!(read_dir(drive.path()).expect("the drive").count(), 0);
        }
    }

    /// `/proc` deletes none of its files, whoever asks.
    #[test]
    fn a_copy_whose_original_cannot_be_deleted_is_told() {
        let desk = desk();
        let done = transfer(
            Manner::Move,
            &["/proc/version".into()],
            &desk.at("b"),
            &Clash::Refuse,
            &desk.trashes,
            &mut |_, _| true,
        );
        assert_eq!(troubles(&done), vec![Trouble::NotAllowed]);
        let there: Vec<_> = done.moved.iter().map(|moved| moved.to.clone()).collect();
        let copies = desk.names("b").into_iter().filter(|name| name != "x");
        assert_eq!(
            there,
            copies
                .map(|name| desk.at("b").join(name))
                .collect::<Vec<_>>()
        );
    }

    #[test]
    fn an_item_that_cannot_leave_its_folder_is_not_copied() {
        // Root changes any folder.
        if getuid().is_root() {
            return;
        }
        let desk = desk();
        let drive = tempfile::tempdir_in("/dev/shm").expect("another drive");
        let mode = |mode| {
            set_permissions(desk.at("a"), Permissions::from_mode(mode)).expect("a mode");
        };
        mode(0o500);
        let mut told = 0;
        let done = transfer(
            Manner::Move,
            &[desk.at("a/x")],
            drive.path(),
            &Clash::Refuse,
            &desk.trashes,
            &mut |_, _| {
                told += 1;
                true
            },
        );
        mode(0o700);
        assert_eq!(troubles(&done), vec![Trouble::NotAllowed]);
        assert_eq!((done.moved, told), (vec![], 0));
        assert_eq!(read_dir(drive.path()).expect("the drive").count(), 0);
    }

    /// Such as a link to the newest of a day's folders.
    #[test]
    fn a_move_deletes_what_it_copied_wherever_its_path_leads_by_then() {
        let desk = desk();
        let drive = tempfile::tempdir_in("/dev/shm").expect("another drive");
        let link = |to: &str| {
            fs::remove_file(desk.at("link")).ok();
            symlink(desk.at(to), desk.at("link")).expect("a link");
        };
        link("a");
        let date = |name: &str| File::open(desk.at(name)).expect("a file");
        let then = SystemTime::UNIX_EPOCH;
        for name in ["a/x", "b/x"] {
            date(name).set_modified(then).expect("a date");
        }
        let done = transfer(
            Manner::Move,
            &[desk.at("link/x")],
            drive.path(),
            &Clash::Refuse,
            &desk.trashes,
            &mut |done, _| {
                if done > 0 {
                    link("b");
                }
                true
            },
        );
        assert_eq!(done.failed, vec![]);
        assert_eq!(desk.says("b/x").as_deref(), Some("b/x"));
        assert_eq!(desk.says("a/x"), None);
    }

    /// `/dev/shm` is a drive of its own.
    #[test]
    fn a_move_to_another_drive_takes_all_or_nothing() {
        let desk = desk();
        let drive = tempfile::tempdir_in("/dev/shm").expect("another drive");
        let moved = |what: &str| {
            let mut told = Vec::new();
            let done = transfer(
                Manner::Move,
                &[desk.at(what)],
                drive.path(),
                &Clash::Refuse,
                &desk.trashes,
                &mut |done, total| {
                    told.push((done, total));
                    true
                },
            );
            (done, told)
        };

        let (done, told) = moved("a");
        assert_eq!(done.failed, vec![]);
        assert_eq!(told, vec![(0, 3), (3, 3)]);
        assert!(!desk.at("a").exists());
        assert_eq!(
            read_to_string(drive.path().join("a/x")).expect("it moved"),
            "a/x"
        );

        let _socket = UnixListener::bind(desk.at("b/socket")).expect("a socket");
        let (done, _) = moved("b");
        assert_eq!(done.moved, vec![]);
        assert_eq!(done.failed[0].path, desk.at("b/socket"));
        assert_eq!(desk.says("b/x").as_deref(), Some("b/x"));
        assert_eq!(read_dir(drive.path()).expect("the drive").count(), 1);
    }
}
