//! What the user answered when each shell asked for its permissions, and the
//! folders they picked for it.
//!
//! Saved to one file under `$XDG_STATE_HOME/domicile/`. Shells are named by
//! the spec they are run by, so an update keeps its answers. Permissions are
//! kept by name: a name this version doesn't know is kept for the one that
//! does, and grants nothing here.

use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// An answer the user gave. A permission without one was never asked for.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Answer {
    Allowed,
    /// Refused, or turned off in Settings. A shell can't ask again.
    Refused,
}

/// One shell's answers, by permission.
pub type Answers = BTreeMap<String, Answer>;

/// Every shell's answers.
#[derive(Debug, Default)]
pub struct ShellAnswers {
    /// `None` when there is nowhere to keep them past this run.
    file: Option<PathBuf>,
    saved: Saved,
}

/// What the file holds, by shell. A shell with a folder is not one the user
/// agreed to run: that takes an entry in `shells`.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
struct Saved {
    shells: BTreeMap<String, Answers>,
    folders: BTreeMap<String, BTreeSet<String>>,
}

/// Where the answers are kept, in Domicile's state directory
/// ([`domicile_xdg::base_dirs::domicile_state`]).
pub fn saved_file(domicile_state: PathBuf) -> PathBuf {
    domicile_state.join("shell-answers.json")
}

impl ShellAnswers {
    /// The answers saved in `file`, which may not exist yet.
    pub fn load(file: PathBuf) -> io::Result<ShellAnswers> {
        let saved = read(&file)?;
        Ok(ShellAnswers {
            file: Some(file),
            saved,
        })
    }

    /// The answer about `permission` for `shell`, or `None` when the user was
    /// never asked.
    pub fn answer(&self, shell: &str, permission: &str) -> Option<Answer> {
        self.saved.shells.get(shell)?.get(permission).copied()
    }

    /// Every shell the user agreed to run, with its answers, by name.
    pub fn shells(&self) -> &BTreeMap<String, Answers> {
        &self.saved.shells
    }

    /// The folders the user picked for `shell`.
    pub fn folders(&self, shell: &str) -> impl Iterator<Item = &str> {
        self.saved
            .folders
            .get(shell)
            .into_iter()
            .flatten()
            .map(String::as_str)
    }

    /// Every shell the user picked a folder for.
    pub fn shells_with_folders(&self) -> impl Iterator<Item = &String> {
        self.saved.folders.keys()
    }

    /// Record that the user agreed to run `shell`, and gave it `answers`.
    /// Earlier answers about other permissions stay.
    ///
    /// The answers hold at once, even when saving them fails: a permission
    /// turned off is off, and the error says it may be back after a restart.
    pub fn record(&mut self, shell: &str, answers: Answers) -> io::Result<()> {
        self.change(|saved| {
            saved
                .shells
                .entry(shell.to_string())
                .or_default()
                .extend(answers);
        })
    }

    /// Record that the user picked `folder` for `shell`. It holds at once, as
    /// an answer does.
    pub fn give_folder(&mut self, shell: &str, folder: String) -> io::Result<()> {
        self.change(|saved| {
            saved
                .folders
                .entry(shell.to_string())
                .or_default()
                .insert(folder);
        })
    }

    /// Take `folder` back from `shell`, at once.
    pub fn take_folder(&mut self, shell: &str, folder: &str) -> io::Result<()> {
        self.change(|saved| {
            if let Some(folders) = saved.folders.get_mut(shell) {
                folders.remove(folder);
                if folders.is_empty() {
                    saved.folders.remove(shell);
                }
            }
        })
    }

    /// Apply `change` to what is saved, and save it.
    fn change(&mut self, change: impl FnOnce(&mut Saved)) -> io::Result<()> {
        // Held until this is saved, so no other desktop saves in between.
        let lock = self.file.as_deref().map(locked).transpose();
        // Another desktop may have saved since this one read the file.
        let latest = self.file.as_deref().map(read).transpose();
        if let Ok(Some(latest)) = &latest {
            self.saved.clone_from(latest);
        }
        change(&mut self.saved);
        let _lock = lock?;
        latest?;
        self.save()
    }

    /// Write every answer, through a temporary file so a reader never sees
    /// half of one.
    fn save(&self) -> io::Result<()> {
        let Some(file) = &self.file else {
            return Err(io::Error::other("there is nowhere to keep them"));
        };
        let temporary = file.with_extension("tmp");
        let mut writing = OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .mode(0o600)
            .open(&temporary)?;
        writing.write_all(&serde_json::to_vec(&self.saved)?)?;
        writing.sync_all()?;
        fs::rename(&temporary, file)
    }
}

/// Waits until no other desktop changes `file`. None does until the answer is
/// dropped. Some network drives have no locks: answers are saved there without.
fn locked(file: &Path) -> io::Result<File> {
    if let Some(directory) = file.parent() {
        fs::create_dir_all(directory)?;
    }
    let lock = OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(false)
        .mode(0o600)
        .open(file.with_extension("lock"))?;
    lock.lock().ok();
    Ok(lock)
}

fn read(file: &Path) -> io::Result<Saved> {
    match fs::read(file) {
        Ok(bytes) => Ok(serde_json::from_slice(&bytes)?),
        Err(why) if why.kind() == io::ErrorKind::NotFound => Ok(Saved::default()),
        Err(why) => Err(why),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const HARBOR: &str = "github:harbor/shell";

    fn answers(given: &[(&str, Answer)]) -> Answers {
        given
            .iter()
            .map(|(permission, answer)| (permission.to_string(), *answer))
            .collect()
    }

    fn desk() -> (tempfile::TempDir, PathBuf) {
        let directory = tempfile::tempdir().expect("a directory");
        let file = directory.path().join("domicile/shell-answers.json");
        (directory, file)
    }

    #[test]
    fn answers_outlive_the_desktop() {
        let (_directory, file) = desk();
        ShellAnswers::load(file.clone())
            .expect("no file yet")
            .record(
                HARBOR,
                answers(&[("screen", Answer::Allowed), ("programs", Answer::Refused)]),
            )
            .expect("saved");

        let again = ShellAnswers::load(file).expect("read");
        assert_eq!(again.answer(HARBOR, "screen"), Some(Answer::Allowed));
        assert_eq!(again.answer(HARBOR, "programs"), Some(Answer::Refused));
        assert_eq!(again.answer(HARBOR, "files"), None, "never asked");
    }

    #[test]
    fn one_shells_answers_say_nothing_about_another() {
        let (_directory, file) = desk();
        let mut kept = ShellAnswers::load(file).expect("no file yet");
        kept.record(HARBOR, answers(&[("screen", Answer::Allowed)]))
            .expect("saved");

        assert_eq!(kept.answer("github:harbor/shell2", "screen"), None);
    }

    #[test]
    fn a_later_answer_replaces_only_its_own_permission() {
        let (_directory, file) = desk();
        let mut kept = ShellAnswers::load(file).expect("no file yet");
        kept.record(
            HARBOR,
            answers(&[("screen", Answer::Allowed), ("files", Answer::Allowed)]),
        )
        .expect("saved");
        kept.record(HARBOR, answers(&[("screen", Answer::Refused)]))
            .expect("saved");

        assert_eq!(kept.answer(HARBOR, "screen"), Some(Answer::Refused));
        assert_eq!(kept.answer(HARBOR, "files"), Some(Answer::Allowed));
    }

    #[test]
    fn a_shell_that_asked_for_nothing_is_still_one_the_user_agreed_to_run() {
        let (_directory, file) = desk();
        ShellAnswers::load(file.clone())
            .expect("no file yet")
            .record(HARBOR, Answers::new())
            .expect("saved");

        let again = ShellAnswers::load(file).expect("read");
        assert!(again.shells().contains_key(HARBOR));
    }

    #[test]
    fn a_folder_outlives_the_desktop_until_it_is_taken_back() {
        let (_directory, file) = desk();
        let mut kept = ShellAnswers::load(file.clone()).expect("no file yet");
        for folder in ["/home/ada/Lake", "/home/ada/Garden"] {
            kept.give_folder(HARBOR, folder.into()).expect("saved");
        }

        let mut again = ShellAnswers::load(file.clone()).expect("read");
        assert_eq!(
            again.folders(HARBOR).collect::<Vec<_>>(),
            ["/home/ada/Garden", "/home/ada/Lake"]
        );
        assert!(!again.shells().contains_key(HARBOR), "not agreed to run");
        for folder in ["/home/ada/Lake", "/home/ada/Garden"] {
            again.take_folder(HARBOR, folder).expect("saved");
        }

        let last = ShellAnswers::load(file).expect("read");
        assert_eq!(last.folders(HARBOR).count(), 0);
        assert_eq!(last.shells_with_folders().count(), 0);
    }

    #[test]
    fn two_desktops_keep_each_others_answers() {
        let (_directory, file) = desk();
        let mut one = ShellAnswers::load(file.clone()).expect("no file yet");
        let mut two = ShellAnswers::load(file.clone()).expect("no file yet");
        one.record(HARBOR, answers(&[("screen", Answer::Refused)]))
            .expect("saved");
        two.record("github:tide/pool", answers(&[("files", Answer::Allowed)]))
            .expect("saved");

        let again = ShellAnswers::load(file).expect("read");
        assert_eq!(again.answer(HARBOR, "screen"), Some(Answer::Refused));
        assert_eq!(
            again.answer("github:tide/pool", "files"),
            Some(Answer::Allowed)
        );
    }

    #[test]
    fn desktops_that_save_at_once_lose_no_answer() {
        let (_directory, file) = desk();
        std::thread::scope(|desktops| {
            for desktop in 0..4 {
                let mut kept = ShellAnswers::load(file.clone()).expect("no file yet");
                desktops.spawn(move || {
                    for shell in 0..10 {
                        kept.record(&format!("{desktop}/{shell}"), Answers::new())
                            .expect("saved");
                    }
                });
            }
        });
        let again = ShellAnswers::load(file).expect("read");
        assert_eq!(again.shells().len(), 40);
    }

    #[test]
    fn a_permission_turned_off_is_off_even_when_it_cannot_be_saved() {
        let (_directory, file) = desk();
        let mut kept = ShellAnswers::load(file.clone()).expect("no file yet");
        kept.record(HARBOR, answers(&[("screen", Answer::Allowed)]))
            .expect("saved");
        fs::create_dir(file.with_extension("tmp")).expect("in the way");

        assert!(kept
            .record(HARBOR, answers(&[("screen", Answer::Refused)]))
            .is_err());
        assert_eq!(kept.answer(HARBOR, "screen"), Some(Answer::Refused));
    }

    #[test]
    fn a_damaged_file_is_said_and_never_replaced() {
        let (_directory, file) = desk();
        let mut kept = ShellAnswers::load(file.clone()).expect("no file yet");
        kept.record(HARBOR, answers(&[("screen", Answer::Refused)]))
            .expect("saved");
        fs::write(&file, "{").expect("damaged");

        assert!(ShellAnswers::load(file.clone()).is_err());
        assert!(kept.record(HARBOR, Answers::new()).is_err());
        assert_eq!(fs::read(&file).expect("still there"), b"{");
    }

    #[test]
    fn only_the_user_can_read_the_file() {
        use std::os::unix::fs::PermissionsExt;

        let (_directory, file) = desk();
        ShellAnswers::load(file.clone())
            .expect("no file yet")
            .record(HARBOR, Answers::new())
            .expect("saved");

        let mode = fs::metadata(file).expect("saved").permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }
}
