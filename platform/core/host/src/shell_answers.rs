//! What the user answered when each shell asked for its permissions, and the
//! folders they picked for it.
//!
//! Saved to one file under `$XDG_STATE_HOME/domicile/`. Shells are named by
//! the spec they are run by, without a version npm has only one of, so an
//! update keeps its answers. That a package's name stays the same doesn't say
//! its publisher did: [`ShellAnswers::is_agreed`] looks. Permissions are kept
//! by name: a name this version doesn't know is kept for the one that does, and
//! grants nothing here.

use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};

use domicile_protocol::{ShellPackage, ShellPublisher, Wanted};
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
    /// What `file` doesn't hold yet, as saving it failed. The next change goes
    /// on top of these.
    unsaved: Vec<Change>,
}

/// Something the user changed.
#[derive(Debug)]
enum Change {
    Agree {
        spec: String,
        publisher: Option<ShellPublisher>,
        answers: Answers,
    },
    Record {
        shell: String,
        answers: Answers,
    },
    GiveFolder {
        shell: String,
        folder: String,
    },
    TakeFolder {
        shell: String,
        folder: String,
    },
}

/// What the file holds, by shell. A shell with a folder is not one the user
/// agreed to run: that takes an entry in `shells`.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
struct Saved {
    shells: BTreeMap<String, Answers>,
    folders: BTreeMap<String, BTreeSet<String>>,
    /// What the user saw when they agreed to run each of `shells`.
    agreed: BTreeMap<String, Agreed>,
}

/// A shell as it was when the user agreed to run it.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Agreed {
    spec: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    publisher: Option<ShellPublisher>,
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
            unsaved: Vec::new(),
        })
    }

    /// The answer about `wanted` for `shell`, or `None` when the user was never
    /// asked. One about every site is also about each.
    pub fn answer(&self, shell: &str, wanted: &Wanted) -> Option<Answer> {
        let answers = self.saved.shells.get(kept_as(shell))?;
        let about = |wanted: &Wanted| answers.get(&wanted.to_string()).copied();
        about(wanted).or_else(|| about(&wanted.permission.into()))
    }

    /// Whether the user agreed to run `shell`: this very version, or another by
    /// the same publisher. A version whose publisher changed or wasn't checked
    /// is new to them, and none of their answers are about it. So is one that
    /// has a publisher where the last had none anyone could tell: from then on,
    /// one without is new.
    pub fn is_agreed(&self, shell: &ShellPackage) -> bool {
        let key = kept_as(&shell.spec);
        self.saved.shells.contains_key(key)
            && match self.saved.agreed.get(key) {
                None => shell.spec == key,
                Some(agreed) => {
                    let is_same_spec = agreed.spec == shell.spec;
                    // A name or a tag stays while what it names moves.
                    let is_same_version = is_same_spec && shell.spec != key;
                    is_same_version
                        || agreed.publisher == shell.publisher
                            && (is_same_spec || shell.publisher.is_some())
                }
            }
    }

    /// Whether the answers kept as `shell`'s are about another publisher's shell
    /// of its name.
    pub fn is_anothers(&self, shell: &ShellPackage) -> bool {
        self.saved.shells.contains_key(kept_as(&shell.spec)) && !self.is_agreed(shell)
    }

    /// Every shell the user agreed to run, with its answers, by [`kept_as`].
    pub fn shells(&self) -> &BTreeMap<String, Answers> {
        &self.saved.shells
    }

    /// The folders the user picked for `shell`.
    pub fn folders(&self, shell: &str) -> impl Iterator<Item = &str> {
        self.saved
            .folders
            .get(kept_as(shell))
            .into_iter()
            .flatten()
            .map(String::as_str)
    }

    /// Every shell the user picked a folder for.
    pub fn shells_with_folders(&self) -> impl Iterator<Item = &String> {
        self.saved.folders.keys()
    }

    /// Record that the user agreed to run the shell at `spec`, from `publisher`,
    /// and gave it `answers`. What they gave another publisher's shell of its
    /// name goes.
    pub fn agree(
        &mut self,
        spec: &str,
        publisher: Option<ShellPublisher>,
        answers: Answers,
    ) -> io::Result<()> {
        self.change(Change::Agree {
            spec: spec.to_string(),
            publisher,
            answers,
        })
    }

    /// Record the user's `answers` about `shell`, which they agreed to run.
    /// Earlier answers about other permissions stay, but a yes about every site
    /// takes in the ones about each, so turning it off turns them off.
    ///
    /// The answers hold at once, even when saving them fails: a permission
    /// turned off is off, and the error says it may be back after a restart.
    pub fn record(&mut self, shell: &str, answers: Answers) -> io::Result<()> {
        self.change(Change::Record {
            shell: shell.to_string(),
            answers,
        })
    }

    /// Record that the user picked `folder` for `shell`. It holds at once, as
    /// an answer does.
    pub fn give_folder(&mut self, shell: &str, folder: String) -> io::Result<()> {
        self.change(Change::GiveFolder {
            shell: shell.to_string(),
            folder,
        })
    }

    /// Take `folder` back from `shell`, at once.
    pub fn take_folder(&mut self, shell: &str, folder: &str) -> io::Result<()> {
        self.change(Change::TakeFolder {
            shell: shell.to_string(),
            folder: folder.to_string(),
        })
    }

    /// Apply `change` to what is saved, after those that weren't, and save it.
    fn change(&mut self, change: Change) -> io::Result<()> {
        // Held until this is saved, so no other desktop saves in between.
        let lock = self.file.as_deref().map(locked).transpose();
        // Another desktop may have saved since this one read the file.
        let latest = self.file.as_deref().map(read).transpose();
        if let Ok(Some(latest)) = &latest {
            self.saved.clone_from(latest);
            for unsaved in &self.unsaved {
                self.saved.apply(unsaved);
            }
        }
        self.saved.apply(&change);
        self.unsaved.push(change);
        let _lock = lock?;
        latest?;
        self.save()?;
        self.unsaved.clear();
        Ok(())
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

impl Saved {
    fn apply(&mut self, change: &Change) {
        match change {
            Change::Agree {
                spec,
                publisher,
                answers,
            } => {
                let key = kept_as(spec);
                if self
                    .shells
                    .insert(key.to_string(), answers.clone())
                    .is_some()
                {
                    self.folders.remove(key);
                }
                let agreed = Agreed {
                    spec: spec.clone(),
                    publisher: publisher.clone(),
                };
                self.agreed.insert(key.to_string(), agreed);
            }
            Change::Record { shell, answers } => {
                let kept = self.shells.entry(kept_as(shell).to_string()).or_default();
                kept.retain(|name, answer| {
                    *answer == Answer::Refused
                        || name.parse::<Wanted>().ok().is_none_or(|wanted| {
                            let every = Wanted::from(wanted.permission).to_string();
                            wanted.site.is_none() || answers.get(&every) != Some(&Answer::Allowed)
                        })
                });
                kept.extend(answers.clone());
            }
            Change::GiveFolder { shell, folder } => {
                self.folders
                    .entry(kept_as(shell).to_string())
                    .or_default()
                    .insert(folder.clone());
            }
            Change::TakeFolder { shell, folder } => {
                let key = kept_as(shell);
                if let Some(folders) = self.folders.get_mut(key) {
                    folders.remove(folder);
                    if folders.is_empty() {
                        self.folders.remove(key);
                    }
                }
            }
        }
    }
}

/// What the answers about the shell at `spec` are kept as: a package from npm
/// by its name, whichever version `spec` names. A tag, a path and a repository
/// stay as they are: each can hold a shell of its own.
pub fn kept_as(spec: &str) -> &str {
    match spec.rsplit_once('@') {
        Some((name, version)) if is_npm_name(name) && is_exact(version) => name,
        _ => spec,
    }
}

/// Whether `text` is a name of npm's, such as `@scope/name`.
fn is_npm_name(text: &str) -> bool {
    let (scope, name) = match text.strip_prefix('@').and_then(|text| text.split_once('/')) {
        Some((scope, name)) => (Some(scope), name),
        None => (None, text),
    };
    scope.into_iter().chain([name]).all(|part| {
        part.starts_with(|first: char| first.is_ascii_alphanumeric())
            && part
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || b"-._~".contains(&byte))
    })
}

/// Whether `text` is one whole version, such as `2.4.0-beta.1`, not a range of
/// them or a tag.
fn is_exact(text: &str) -> bool {
    let core = text.split(['-', '+']).next().unwrap_or(text);
    core.split('.').count() == 3
        && core
            .split('.')
            .all(|part| !part.is_empty() && part.bytes().all(|byte| byte.is_ascii_digit()))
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

    fn wanted(name: &str) -> Wanted {
        name.parse().expect("a permission")
    }

    #[test]
    fn only_a_version_of_a_package_from_npm_is_kept_as_its_name() {
        for (spec, name) in [
            ("harbor-shell@2.4.0", "harbor-shell"),
            ("@pine/harbor@2.4.0-beta.1", "@pine/harbor"),
        ] {
            assert_eq!(kept_as(spec), name);
        }
        for spec in [
            "harbor-shell",
            "@pine/harbor",
            "harbor-shell@next",
            "harbor-shell@2",
            "harbor-shell@2.4.x",
            "/home/oak/harbor@2.4.0",
            "./harbor@2.4.0",
            "github:pine/harbor@2.4.0",
            "@pine/harbor/deep@2.4.0",
            "@2.4.0",
        ] {
            assert_eq!(kept_as(spec), spec);
        }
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
        assert_eq!(
            again.answer(HARBOR, &wanted("screen")),
            Some(Answer::Allowed)
        );
        assert_eq!(
            again.answer(HARBOR, &wanted("programs")),
            Some(Answer::Refused)
        );
        assert_eq!(again.answer(HARBOR, &wanted("files")), None, "never asked");
    }

    #[test]
    fn one_shells_answers_say_nothing_about_another() {
        let (_directory, file) = desk();
        let mut kept = ShellAnswers::load(file).expect("no file yet");
        kept.record(HARBOR, answers(&[("screen", Answer::Allowed)]))
            .expect("saved");

        assert_eq!(kept.answer("github:harbor/shell2", &wanted("screen")), None);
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

        assert_eq!(
            kept.answer(HARBOR, &wanted("screen")),
            Some(Answer::Refused)
        );
        assert_eq!(kept.answer(HARBOR, &wanted("files")), Some(Answer::Allowed));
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
        assert_eq!(
            again.answer(HARBOR, &wanted("screen")),
            Some(Answer::Refused)
        );
        assert_eq!(
            again.answer("github:tide/pool", &wanted("files")),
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
        assert_eq!(
            kept.answer(HARBOR, &wanted("screen")),
            Some(Answer::Refused)
        );
    }

    #[test]
    fn answers_that_were_not_saved_hold_through_later_ones_and_are_saved_with_them() {
        let (_directory, file) = desk();
        let in_the_way = file.with_extension("tmp");
        let mut kept = ShellAnswers::load(file.clone()).expect("no file yet");
        kept.record(HARBOR, answers(&[("screen", Answer::Allowed)]))
            .expect("saved");
        fs::create_dir(&in_the_way).expect("in the way");

        kept.record(HARBOR, answers(&[("screen", Answer::Refused)]))
            .expect_err("not saved");
        kept.agree("reef@1.0.0", None, Answers::new())
            .expect_err("not saved");
        kept.give_folder(HARBOR, "/home/ada/Lake".into())
            .expect_err("not saved");
        let holds = |kept: &ShellAnswers| {
            assert_eq!(
                kept.answer(HARBOR, &wanted("screen")),
                Some(Answer::Refused)
            );
            assert!(kept.shells().contains_key("reef"));
            assert_eq!(kept.saved.agreed["reef"].spec, "reef@1.0.0");
            assert_eq!(kept.folders(HARBOR).count(), 1);
        };
        holds(&kept);

        // Another desktop saves meanwhile.
        fs::remove_dir(&in_the_way).expect("out of the way");
        let mut other = ShellAnswers::load(file.clone()).expect("read");
        other
            .record("github:tide/pool", answers(&[("files", Answer::Allowed)]))
            .expect("saved");
        kept.record(HARBOR, answers(&[("files", Answer::Refused)]))
            .expect("saved");
        let again = ShellAnswers::load(file.clone()).expect("read");
        holds(&again);
        assert_eq!(
            again.answer("github:tide/pool", &wanted("files")),
            Some(Answer::Allowed)
        );

        // Once saved, what another desktop answers after that stands.
        let mut other = ShellAnswers::load(file.clone()).expect("read");
        other
            .record(HARBOR, answers(&[("screen", Answer::Allowed)]))
            .expect("saved");
        kept.record(HARBOR, Answers::new()).expect("saved");
        assert_eq!(
            kept.answer(HARBOR, &wanted("screen")),
            Some(Answer::Allowed)
        );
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
