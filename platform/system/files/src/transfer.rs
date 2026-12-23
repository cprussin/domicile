//! Moves and copies items into a folder.

use std::ffi::OsStr;
use std::fs::{self, File};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use rustix::fs::syncfs;

use crate::copying::{copy, measure, Going};
use crate::free_name::names;
use crate::removing::remove;
use crate::rename::move_to_free;
use crate::trash::{without_links, Trashes};
use crate::trouble::FilesError;
use crate::wire::{Clash, Failure, Move};

/// The copies this service has made, for a name no other has.
static COPIES: AtomicU64 = AtomicU64::new(0);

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
        match job.start(&mut done.replaced) {
            Ok(Started::There(to)) => done.moved.push(job.went(to)),
            Ok(Started::ToCopy) => to_copy.push((job, measure(path))),
            Err(why) => done.failed.push(why.about(path.clone())),
        }
    }

    let total = to_copy.iter().map(|(_, bytes)| bytes).sum();
    let mut before = 0;
    let mut goes_on = to_copy.is_empty() || going(0, total);
    for (job, bytes) in to_copy {
        let copied = if goes_on {
            let mut copied = before;
            job.copy(&mut done, &mut |more| {
                copied += more;
                goes_on = going(copied, total);
                goes_on
            })
        } else {
            Err(FilesError::Canceled)
        };
        match copied {
            Ok(Some(to)) => done.moved.push(job.went(to)),
            Ok(None) => {}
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
    /// It takes a copy to get there.
    ToCopy,
}

impl Job<'_> {
    fn went(&self, to: PathBuf) -> Move {
        Move {
            from: self.path.to_path_buf(),
            to,
        }
    }

    /// Checks that the item can go, and moves it if that takes no copy.
    fn start(&self, replaced: &mut Vec<Move>) -> Result<Started, FilesError> {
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
            Manner::Copy => Ok(Started::ToCopy),
            Manner::Move if item == to => Ok(Started::There(self.path.to_path_buf())),
            Manner::Move => match self.settle(&item, self.clash, replaced) {
                Err(FilesError::Io(why)) if why.kind() == ErrorKind::CrossesDevices => {
                    Ok(Started::ToCopy)
                }
                settled => settled.map(Started::There),
            },
        }
    }

    /// Copies the item, and for a move deletes the original. Gives back where
    /// it is, or nothing when `done` says what in it kept it from moving.
    fn copy(
        &self,
        done: &mut Transferred,
        going: &mut Going<'_>,
    ) -> Result<Option<PathBuf>, FilesError> {
        let to = self.into.join(self.name());
        // Beside the original, it would replace what it is a copy of.
        let beside = without_links(self.path)? == without_links(&to)?;
        let clash = if beside { &Clash::KeepBoth } else { self.clash };
        if *clash == Clash::Refuse && fs::symlink_metadata(&to).is_ok() {
            return Err(std::io::Error::from(ErrorKind::AlreadyExists).into());
        }

        // Hidden until it is whole.
        let partial = self.into.join(format!(
            ".domicile-files-{}-{}",
            std::process::id(),
            COPIES.fetch_add(1, Ordering::Relaxed)
        ));
        let copied = copy(self.path, &partial, going).and_then(|left_out| {
            let whole = self.manner == Manner::Copy || left_out.is_empty();
            done.failed
                .extend(left_out.into_iter().map(|(path, why)| why.about(path)));
            whole
                .then(|| self.settle(&partial, clash, &mut done.replaced))
                .transpose()
        });
        if !matches!(copied, Ok(Some(_))) && fs::symlink_metadata(&partial).is_ok() {
            remove(&partial)?;
        }
        if self.manner == Manner::Move && matches!(copied, Ok(Some(_))) {
            // A drive pulled out next still has it.
            syncfs(File::open(self.into)?).map_err(std::io::Error::from)?;
            self.trashes.delete(self.path)?;
        }
        copied
    }

    /// Moves `item` into the folder under the name it gets there.
    fn settle(
        &self,
        item: &Path,
        clash: &Clash,
        replaced: &mut Vec<Move>,
    ) -> Result<PathBuf, FilesError> {
        let name = self.name();
        let to = self.into.join(name);
        match clash {
            Clash::Refuse => {
                move_to_free(item, &to)?;
                Ok(to)
            }
            Clash::KeepBoth => {
                let folder = fs::symlink_metadata(item)?.is_dir();
                for name in names(&name.to_string_lossy(), folder) {
                    let to = self.into.join(name);
                    match move_to_free(item, &to) {
                        Err(why) if why.kind() == ErrorKind::AlreadyExists => {}
                        moved => return Ok(moved.map(|()| to)?),
                    }
                }
                unreachable!("there is always another name")
            }
            Clash::Replace { at } => {
                match move_to_free(item, &to) {
                    Err(why) if why.kind() == ErrorKind::AlreadyExists => {
                        replaced.push(Move {
                            to: self.trashes.put(&to, at)?,
                            from: to.clone(),
                        });
                        move_to_free(item, &to)?;
                    }
                    moved => moved?,
                }
                Ok(to)
            }
        }
    }

    fn name(&self) -> &OsStr {
        self.path.file_name().unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use std::fs::{create_dir_all, read_dir, read_to_string, write};
    use std::os::unix::net::UnixListener;

    use tempfile::{tempdir, TempDir};

    use super::*;
    use crate::trash::device_of;
    use crate::wire::Trouble;

    struct Desk {
        root: TempDir,
        trashes: Trashes,
    }

    /// Folders `a` and `b`, each with a file `x` that says where it is.
    fn desk() -> Desk {
        let root = tempdir().expect("a folder");
        let trashes = Trashes {
            home: root.path().join("Trash"),
            uid: rustix::process::getuid().as_raw(),
            mounts: vec!["/".into()],
            device_of,
        };
        let desk = Desk { root, trashes };
        desk.file("a/x");
        desk.file("b/x");
        desk
    }

    impl Desk {
        fn at(&self, name: &str) -> PathBuf {
            self.root.path().join(name)
        }

        fn file(&self, name: &str) {
            let path = self.at(name);
            create_dir_all(path.parent().expect("a folder")).expect("a folder");
            write(path, name).expect("a file");
        }

        fn says(&self, name: &str) -> Option<String> {
            read_to_string(self.at(name)).ok()
        }

        fn names(&self, folder: &str) -> Vec<String> {
            let mut names: Vec<_> = read_dir(self.at(folder))
                .expect("a folder")
                .map(|entry| {
                    let name = entry.expect("an item").file_name();
                    name.into_string().expect("a UTF-8 name")
                })
                .collect();
            names.sort();
            names
        }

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
    fn a_missing_folder_takes_nothing() {
        for manner in [Manner::Move, Manner::Copy] {
            let desk = desk();
            let done = desk.transfer(manner, &["a/x"], "gone", Clash::Refuse);
            assert_eq!(troubles(&done), vec![Trouble::Missing]);
            assert_eq!(desk.says("a/x").as_deref(), Some("a/x"));
        }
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
