//! What the user lets each shell do beyond the everyday, and the questions
//! that ask them.
//!
//! A shell may use a permission its package lists. One that is not
//! [everyday](Permission::is_everyday) also needs the user's yes, which
//! Domicile asks for on its own screen (`docs/architecture/OWN-SCREEN.md`). A
//! running shell can ask for each once; after that the answer is a switch in
//! Settings.
//!
//! The first question about a shell comes before any of its code runs: whether
//! to use it at all, with everything it lists beyond the everyday.
//!
//! A package can list some for one site alone, and the user is asked about each
//! site ([`Wanted`]).
//!
//! A running shell that was taken out of the gallery is asked about too: whether
//! to stop using it. That answer is the asker's to act on, and is not kept.
//!
//! A running shell can also ask for a folder. The user picks which, so it needs
//! no permission, and it may read what is in there from then on.

use std::collections::{BTreeMap, VecDeque};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use domicile_protocol::{
    AskedPermission, FileChooserAnswer, FileChooserDialog, KnownShell, ListedSite, Permission,
    PermissionSwitch, PortalAnswer, PortalKind, PortalRequest, Settled, ShellAnswer, ShellPackage,
    ShellPermissionChange, ShellQuestion, Wanted,
};

use crate::shell_answers::{kept_as, Answer, Answers, ShellAnswers};

/// The page that asks, so its questions go when it does.
pub type Asker = usize;

/// Settings, which asks for no page: what it asks stays until it is answered.
const SETTINGS: Asker = usize::MAX;

/// Told what the user answered.
pub type Settle = Box<dyn FnOnce(Settled) + Send>;

/// Told the folder the user picked, or `None` when they picked none.
pub type Give = Box<dyn FnOnce(Option<String>) + Send>;

/// Folder questions are answered as applications' requests are, so their ids
/// start past any those reach.
const FOLDER_IDS: u32 = 1 << 30;

/// How many times in a row the user says no to a folder before the shell may
/// no longer ask.
const NOES: u32 = 3;

/// A question for Domicile's own screen.
#[derive(Clone, Debug, PartialEq)]
pub enum Question {
    Shell(ShellQuestion),
    Folder(Box<FolderQuestion>),
}

/// A shell wants the user to pick a folder it may read.
#[derive(Clone, Debug, PartialEq)]
pub struct FolderQuestion {
    /// The shell's name for itself.
    pub name: String,
    /// The dialog, from the shell's spec, titled with its reason.
    pub request: PortalRequest,
    /// The user's home, with every link resolved.
    pub home: PathBuf,
}

/// Shows a question on Domicile's own screen, or takes the screen down.
type Show = Arc<dyn Fn(Option<Question>) + Send + Sync>;

/// How many new permissions an update asks about one by one, so it can't keep the
/// user from their desktop with questions.
const MOST_ONE_BY_ONE: usize = 5;

/// Every shell's permissions, and the questions waiting for the user. Clones
/// share them.
#[derive(Clone)]
pub struct ShellPermissions(Arc<Mutex<State>>);

struct State {
    answers: ShellAnswers,
    show: Show,
    /// The first is the one on the screen, unless the desktop is locked.
    questions: VecDeque<Waiting>,
    last_id: u32,
    locked: bool,
    /// How many times in a row the user picked no folder for each shell.
    noes: BTreeMap<String, u32>,
}

/// A question, and who waits for its answer.
enum Waiting {
    Shell {
        question: ShellQuestion,
        settle: Vec<(Asker, Settle)>,
    },
    Folder {
        question: Box<FolderQuestion>,
        give: Vec<(Asker, Give)>,
    },
}

impl Waiting {
    fn id(&self) -> u32 {
        match self {
            Waiting::Shell { question, .. } => question.id,
            Waiting::Folder { question, .. } => question.request.id,
        }
    }

    fn question(&self) -> Question {
        match self {
            Waiting::Shell { question, .. } => Question::Shell(question.clone()),
            Waiting::Folder { question, .. } => Question::Folder(question.clone()),
        }
    }

    /// Forget the page `asker`. Whether another still waits.
    fn waits_without(&mut self, asker: Asker) -> bool {
        match self {
            Waiting::Shell { settle, .. } => {
                settle.retain(|(who, _)| *who != asker);
                !settle.is_empty()
            }
            Waiting::Folder { give, .. } => {
                give.retain(|(who, _)| *who != asker);
                !give.is_empty()
            }
        }
    }
}

/// What an answer changed. The pages that asked wait for
/// [`settle`](Self::settle).
#[must_use]
pub struct Answered {
    /// The shell the answer is about, by its spec.
    pub shell: String,
    /// Why the answer may be gone after a restart.
    pub unsaved: Option<String>,
    settled: Settled,
    waiting: Vec<(Asker, Settle)>,
}

impl Answered {
    /// Tell the pages that asked. Once the browser knows, so a page that hears
    /// yes can use it.
    pub fn settle(self) {
        for (_, settle) in self.waiting {
            settle(self.settled);
        }
    }
}

impl Default for ShellPermissions {
    /// Nothing answered, and no screen to ask on.
    fn default() -> Self {
        ShellPermissions::new(ShellAnswers::default(), |_| {})
    }
}

impl ShellPermissions {
    /// The answers given so far. Questions are shown with `show`, which must not
    /// wait or call back in here.
    pub fn new(
        answers: ShellAnswers,
        show: impl Fn(Option<Question>) + Send + Sync + 'static,
    ) -> ShellPermissions {
        ShellPermissions(Arc::new(Mutex::new(State {
            answers,
            show: Arc::new(show),
            questions: VecDeque::new(),
            last_id: 0,
            locked: false,
            noes: BTreeMap::new(),
        })))
    }

    /// Go by `answers`, the ones saved before. Called before any shell asks.
    pub fn keep(&self, answers: ShellAnswers) {
        self.0.lock().unwrap().answers = answers;
    }

    /// Whether `shell` may use `permission` now.
    pub fn allows(&self, shell: &ShellPackage, permission: Permission) -> bool {
        shell.lists(permission) && self.allows_listed(shell, &permission.into())
    }

    /// Everything `shell` may use now, or `None` when that is everything.
    pub fn allowed(&self, shell: &ShellPackage) -> Option<Vec<Permission>> {
        let listed = shell.permissions.as_ref()?;
        Some(
            listed
                .iter()
                .copied()
                .filter(|&permission| self.allows(shell, permission))
                .collect(),
        )
    }

    /// What `shell` may use now on one site each, beyond
    /// [`allowed`](Self::allowed).
    pub fn allowed_on_sites(&self, shell: &ShellPackage) -> Vec<ListedSite> {
        let narrower = !shell.lists(Permission::SignedInPages);
        shell
            .sites
            .iter()
            .filter(|listed| narrower && self.allows_listed(shell, &listed.wanted()))
            .map(|listed| ListedSite {
                site: listed.site.clone(),
                reason: None,
            })
            .collect()
    }

    /// Whether the user lets `shell` use `wanted`, which its package lists.
    fn allows_listed(&self, shell: &ShellPackage, wanted: &Wanted) -> bool {
        needs_no_answer(shell, wanted.permission)
            || self.0.lock().unwrap().answer(shell, wanted) == Some(Answer::Allowed)
    }

    /// Whether the user picked a folder for `shell` that `path`, with every link
    /// resolved, is in. A relative path is in none.
    pub fn gave(&self, shell: &ShellPackage, path: &Path) -> bool {
        path.is_absolute()
            && path.canonicalize().is_ok_and(|path| {
                let state = self.0.lock().unwrap();
                let mut folders = state.answers.folders(&shell.spec);
                !state.answers.is_anothers(shell) && folders.any(|folder| path.starts_with(folder))
            })
    }

    /// Whether nothing is at `path`, whose directory is in a folder the user
    /// picked for `shell`. A link that leads nowhere is something.
    pub fn is_missing(&self, shell: &ShellPackage, path: &Path) -> bool {
        path.file_name().is_some()
            && path.parent().is_some_and(|parent| self.gave(shell, parent))
            && path
                .symlink_metadata()
                .is_err_and(|why| why.kind() == io::ErrorKind::NotFound)
    }

    /// The folders the user picked for `shell`.
    pub fn folders(&self, shell: &str) -> Vec<String> {
        let state = self.0.lock().unwrap();
        state.answers.folders(shell).map(str::to_string).collect()
    }

    /// The `running` shells, then the others the user agreed to or picked a
    /// folder for, with a switch for each permission they are asked about.
    pub fn known(&self, running: &[ShellPackage]) -> Vec<KnownShell> {
        let mut shells: Vec<KnownShell> = Vec::new();
        for shell in running {
            if !shells.iter().any(|known| known.spec == shell.spec) {
                shells.push(KnownShell {
                    spec: shell.spec.clone(),
                    name: shell.name.clone(),
                    running: true,
                    bundled: shell.bundled,
                    permissions: asked_about(shell)
                        .filter(|(wanted, _)| !needs_no_answer(shell, wanted.permission))
                        .map(|(wanted, _)| PermissionSwitch {
                            allowed: self.allows_listed(shell, &wanted),
                            permission: wanted.permission,
                            site: wanted.site,
                        })
                        .collect(),
                    folders: self.folders(&shell.spec),
                });
            }
        }
        let state = self.0.lock().unwrap();
        let running: Vec<&str> = running.iter().map(|shell| kept_as(&shell.spec)).collect();
        let agreed = state.answers.shells();
        let given = state.answers.shells_with_folders();
        for spec in agreed.keys().chain(given) {
            let is_running = running.contains(&spec.as_str());
            if !is_running && !shells.iter().any(|known| known.spec == *spec) {
                shells.push(KnownShell {
                    spec: spec.clone(),
                    name: None,
                    running: false,
                    bundled: false,
                    permissions: agreed
                        .get(spec)
                        .into_iter()
                        .flatten()
                        .filter_map(switch)
                        .collect(),
                    folders: state.answers.folders(spec).map(str::to_string).collect(),
                });
            }
        }
        shells
    }

    /// Make the user's `change` from Settings, with the `running` shells on the
    /// desk. One that can't be saved holds until the desktop restarts.
    ///
    /// A shell draws Settings' window, so one that is not Domicile's could have
    /// the user press a switch they don't see. While one runs, switching a
    /// permission on asks on Domicile's own screen first.
    pub fn set(
        &self,
        change: &ShellPermissionChange,
        running: &[ShellPackage],
    ) -> Result<(), String> {
        let mut state = self.0.lock().unwrap();
        let saved = match change {
            ShellPermissionChange::Switch {
                shell,
                permission,
                site,
                allowed,
            } => {
                // An answer is also what lets a shell run unasked.
                if !state.answers.shells().contains_key(kept_as(shell)) {
                    return Err(format!("{shell} is no shell you agreed to run"));
                }
                let wanted = Wanted {
                    permission: *permission,
                    site: site.clone(),
                };
                if *allowed && running.iter().any(|shell| !shell.bundled) {
                    let name = running
                        .iter()
                        .find(|known| known.spec == *shell)
                        .map_or_else(|| shell.clone(), name_of);
                    let asked = AskedPermission {
                        permission: wanted.to_string(),
                        reason: None,
                    };
                    let question = asks(shell.clone(), name, vec![asked]);
                    state.question(SETTINGS, question, Box::new(|_| {}));
                    return Ok(());
                }
                let answer = match allowed {
                    true => Answer::Allowed,
                    false => Answer::Refused,
                };
                let answers = Answers::from([(wanted.to_string(), answer)]);
                state.answers.record(shell, answers)
            }
            ShellPermissionChange::TakeFolder { shell, folder } => {
                state.answers.take_folder(shell, folder)
            }
        };
        saved.map_err(|why| format!("it holds until you restart, but could not be saved: {why}"))
    }

    /// Ask the user to let `shell` run, and for what it lists beyond the
    /// everyday, giving its reasons. Of one they agreed to before, such as an
    /// earlier version, they are asked only about what they never answered, and
    /// it runs whatever they say. `settle` hears the answer, at once when there
    /// is nothing to ask. One that newly lists over [`MOST_ONE_BY_ONE`] is asked
    /// about as a new shell is. `starting` is whether no other shell is in use.
    pub fn ask_to_run(&self, asker: Asker, shell: &ShellPackage, starting: bool, settle: Settle) {
        let mut state = self.0.lock().unwrap();
        let mut new = unasked(shell, &state.answers);
        if shell.bundled || state.answers.is_agreed(shell) && new.len() <= MOST_ONE_BY_ONE {
            // The last is asked last, so its answer is the one to wait for.
            let last = new.pop();
            for asked in new {
                state.question(asker, about(shell, vec![asked]), Box::new(|_| ()));
            }
            // Whatever they say, they agreed to run it.
            let settle: Settle = Box::new(|_| settle(Settled::Agreed));
            match last {
                Some(asked) => state.question(asker, about(shell, vec![asked]), settle),
                None => {
                    drop(state);
                    settle(Settled::Agreed);
                }
            }
        } else {
            let (everyday, asked): (Vec<_>, Vec<_>) =
                asked_about(shell).partition(|(wanted, _)| wanted.permission.is_everyday());
            let permissions = asked
                .into_iter()
                .map(|(wanted, reason)| AskedPermission {
                    permission: wanted.to_string(),
                    reason: reason.cloned(),
                })
                .collect();
            let question = ShellQuestion {
                publisher: shell.publisher.clone(),
                first_use: true,
                starting,
                everyday: everyday
                    .into_iter()
                    .map(|(wanted, _)| wanted.to_string())
                    .collect(),
                ..about(shell, permissions)
            };
            state.question(asker, question, settle);
        }
    }

    /// Ask the user whether to stop using `shell`, which was taken down for
    /// `why`. `settle` hears the answer.
    pub fn ask_to_leave(&self, asker: Asker, shell: &ShellPackage, why: String, settle: Settle) {
        let question = ShellQuestion {
            taken_down: Some(why),
            ..about(shell, vec![])
        };
        self.0.lock().unwrap().question(asker, question, settle);
    }

    /// Ask the user to let `shell`, which lists `wanted`, use it. `settle`
    /// hears the answer, at once when it was given before.
    pub fn ask(
        &self,
        asker: Asker,
        shell: &ShellPackage,
        wanted: &Wanted,
        reason: Option<String>,
        settle: Settle,
    ) {
        let mut state = self.0.lock().unwrap();
        let answer = if needs_no_answer(shell, wanted.permission) {
            Some(Answer::Allowed)
        } else if state.answers.is_anothers(shell) {
            // Their answer would be about the other one.
            Some(Answer::Refused)
        } else {
            state.answer(shell, wanted)
        };
        match answer {
            Some(answer) => {
                drop(state);
                settle(match answer {
                    Answer::Allowed => Settled::Agreed,
                    Answer::Refused => Settled::Declined,
                });
            }
            None => {
                let permission = wanted.to_string();
                let question = about(shell, vec![AskedPermission { permission, reason }]);
                state.question(asker, question, settle);
            }
        }
    }

    /// Ask the user to pick a folder that `shell` may read, starting in `home`.
    /// `give` hears which. Fails once they have said no too often, or chose
    /// another publisher's shell of its name.
    pub fn ask_for_folder(
        &self,
        asker: Asker,
        shell: &ShellPackage,
        reason: Option<String>,
        home: &Path,
        give: Give,
    ) -> Result<(), String> {
        let real_home = home.canonicalize().unwrap_or_else(|_| home.into());
        let mut state = self.0.lock().unwrap();
        let spec = &shell.spec;
        if state.noes.get(spec).is_some_and(|&noes| noes >= NOES) {
            return Err(format!(
                "the user picked no folder for {spec} {NOES} times in a row, so it may ask again \
                 once the desktop restarts"
            ));
        }
        if state.answers.is_anothers(shell) {
            return Err(format!(
                "the user has since agreed to run {spec} from another publisher"
            ));
        }
        let same = state
            .questions
            .iter_mut()
            .find_map(|waiting| match waiting {
                Waiting::Folder { question, give } if question.request.app_id == *spec => {
                    Some(give)
                }
                _ => None,
            });
        if let Some(waiting) = same {
            waiting.push((asker, give));
            return Ok(());
        }
        state.last_id += 1;
        let question = Box::new(FolderQuestion {
            home: real_home,
            name: name_of(shell),
            request: PortalRequest {
                id: FOLDER_IDS + state.last_id,
                app_id: spec.clone(),
                parent_app_id: None,
                kind: PortalKind::FileChooser(FileChooserDialog {
                    directory: true,
                    ..FileChooserDialog::open(
                        reason.unwrap_or_default(),
                        home.to_string_lossy().into_owned(),
                    )
                }),
            },
        });
        state.wait(Waiting::Folder {
            question,
            give: vec![(asker, give)],
        });
        Ok(())
    }

    /// Whether `id` is a folder question's, not an application's request.
    pub fn is_for_a_folder(id: u32) -> bool {
        id >= FOLDER_IDS
    }

    /// Take the user's `answer` to the folder question `id`, tell the pages that
    /// asked, and show the next. Says when the folder was not saved, or when
    /// nothing asks `id`.
    pub fn folder_answered(&self, id: u32, answer: PortalAnswer) -> Result<(), String> {
        let folder = picked(&answer);
        let mut state = self.0.lock().unwrap();
        let (question, waiting) = match state.questions.pop_front() {
            Some(Waiting::Folder { question, give }) if question.request.id == id => {
                (question, give)
            }
            other => {
                state.put_back(other);
                return Err(format!("no question {id} is being asked"));
            }
        };
        let shell = question.request.app_id;
        // A folder with the whole home in it takes the `files` permission.
        let folder = folder.filter(|folder| !question.home.starts_with(folder));
        let saved = match &folder {
            Some(folder) => {
                state.noes.remove(&shell);
                state.answers.give_folder(&shell, folder.clone())
            }
            // The screen failing says nothing of what the user wants.
            None => {
                if answer == PortalAnswer::Canceled {
                    *state.noes.entry(shell.clone()).or_default() += 1;
                }
                Ok(())
            }
        };
        state.show_the_first();
        drop(state);
        for (_, give) in waiting {
            give(folder.clone());
        }
        saved.map_err(|why| {
            format!(
                "the folder picked for {shell} was not saved, so it is gone after a restart: {why}"
            )
        })
    }

    /// Take the user's `answer` to the question `id`, and show the next.
    pub fn answered(&self, id: u32, answer: ShellAnswer) -> Result<Answered, String> {
        let mut state = self.0.lock().unwrap();
        let (question, waiting) = match state.questions.pop_front() {
            Some(Waiting::Shell { question, settle }) if question.id == id => (question, settle),
            other => {
                state.put_back(other);
                return Err(format!("no question {id} is being asked"));
            }
        };
        let (settled, given) = settled(&question, &answer);
        let unsaved = given.and_then(|answers| {
            let ShellQuestion {
                shell, publisher, ..
            } = &question;
            let saved = match question.first_use {
                true => state.answers.agree(shell, publisher.clone(), answers),
                false => state.answers.record(shell, answers),
            };
            saved.err().map(|why| why.to_string())
        });
        state.show_the_first();
        Ok(Answered {
            shell: question.shell,
            unsaved,
            settled,
            waiting,
        })
    }

    /// Drop what the page `asker` asked: it is gone.
    pub fn withdraw(&self, asker: Asker) {
        let mut state = self.0.lock().unwrap();
        let first = state.first_id();
        state
            .questions
            .retain_mut(|waiting| waiting.waits_without(asker));
        if state.first_id() != first {
            state.show_the_first();
        }
    }

    /// The desktop locked or unlocked. Nothing is asked while it is locked: the
    /// user may not be the one at it.
    pub fn locked(&self, locked: bool) {
        let mut state = self.0.lock().unwrap();
        if state.locked != locked {
            state.locked = locked;
            state.show_the_first();
        }
    }

    /// The question about what a shell may do that is on the screen, for a
    /// page's channel that just connected.
    pub fn asking(&self) -> Option<ShellQuestion> {
        match self.0.lock().unwrap().asking() {
            Some(Question::Shell(question)) => Some(question),
            Some(Question::Folder(_)) | None => None,
        }
    }
}

impl State {
    fn answer(&self, shell: &ShellPackage, wanted: &Wanted) -> Option<Answer> {
        match self.answers.is_anothers(shell) {
            true => None,
            false => self.answers.answer(&shell.spec, wanted),
        }
    }

    /// Put `question` in line, or wait for the same one with who asked first.
    fn question(&mut self, asker: Asker, question: ShellQuestion, settle: Settle) {
        let same = self.questions.iter_mut().find_map(|waiting| match waiting {
            Waiting::Shell {
                question: asked,
                settle,
            } if asked.shell == question.shell
                && asked.first_use == question.first_use
                && asked.taken_down == question.taken_down
                && names(asked).eq(names(&question)) =>
            {
                Some(settle)
            }
            _ => None,
        });
        if let Some(waiting) = same {
            waiting.push((asker, settle));
            return;
        }
        self.last_id += 1;
        self.wait(Waiting::Shell {
            question: ShellQuestion {
                id: self.last_id,
                ..question
            },
            settle: vec![(asker, settle)],
        });
    }

    /// Put `waiting` last in line.
    fn wait(&mut self, waiting: Waiting) {
        self.questions.push_back(waiting);
        if self.questions.len() == 1 {
            self.show_the_first();
        }
    }

    /// Return `first` to the front of the line.
    fn put_back(&mut self, first: Option<Waiting>) {
        if let Some(first) = first {
            self.questions.push_front(first);
        }
    }

    fn first_id(&self) -> Option<u32> {
        self.questions.front().map(Waiting::id)
    }

    fn asking(&self) -> Option<Question> {
        self.questions
            .front()
            .filter(|_| !self.locked)
            .map(Waiting::question)
    }

    // Under the lock, so two threads cannot show theirs in the wrong order.
    fn show_the_first(&self) {
        (self.show)(self.asking());
    }
}

/// Whether listing `permission` is enough for `shell`. A shell that comes with
/// Domicile is trusted as Domicile is.
fn needs_no_answer(shell: &ShellPackage, permission: Permission) -> bool {
    shell.bundled || shell.permissions.is_none() || permission.is_everyday()
}

/// What `shell` lists that the user has to answer for, and never did.
pub fn unasked(shell: &ShellPackage, answers: &ShellAnswers) -> Vec<AskedPermission> {
    asked_about(shell)
        .filter(|(wanted, _)| !needs_no_answer(shell, wanted.permission))
        .filter(|(wanted, _)| answers.answer(&shell.spec, wanted).is_none())
        .map(|(wanted, reason)| AskedPermission {
            permission: wanted.to_string(),
            reason: reason.cloned(),
        })
        .collect()
}

/// Everything `shell` lists, and why it wants it.
fn asked_about(shell: &ShellPackage) -> impl Iterator<Item = (Wanted, Option<&String>)> {
    shell
        .permissions
        .iter()
        .flatten()
        .map(|&permission| (permission.into(), shell.reasons.get(&permission)))
        .chain(shell.on_sites())
}

/// The switch for an answer kept by name. `None` for a permission this version
/// does not know, which grants nothing here.
fn switch((name, answer): (&String, &Answer)) -> Option<PermissionSwitch> {
    let known = name.parse::<Wanted>();
    known.ok().map(|wanted| PermissionSwitch {
        permission: wanted.permission,
        site: wanted.site,
        allowed: *answer == Answer::Allowed,
    })
}

/// What `shell` calls itself, or where it comes from.
fn name_of(shell: &ShellPackage) -> String {
    shell.name.clone().unwrap_or_else(|| shell.spec.clone())
}

/// The folder `answer` picks, with every link resolved. `None` when it picks
/// none, or one that is gone.
fn picked(answer: &PortalAnswer) -> Option<String> {
    let PortalAnswer::FileChooser(FileChooserAnswer { paths, .. }) = answer else {
        return None;
    };
    let [path] = paths.as_slice() else {
        return None;
    };
    let folder = Path::new(path)
        .canonicalize()
        .ok()
        .filter(|folder| folder.is_dir())?;
    // A shell names a path in text, so it could reach no other.
    folder.to_str().map(str::to_string)
}

/// A question about a running `shell`, before it has an id.
fn about(shell: &ShellPackage, permissions: Vec<AskedPermission>) -> ShellQuestion {
    asks(shell.spec.clone(), name_of(shell), permissions)
}

/// A question about the shell at `shell`, called `name`, before it has an id.
fn asks(shell: String, name: String, permissions: Vec<AskedPermission>) -> ShellQuestion {
    ShellQuestion {
        id: 0,
        name,
        shell,
        publisher: None,
        first_use: false,
        starting: false,
        permissions,
        everyday: vec![],
        taken_down: None,
    }
}

/// What `question` asks for.
fn names(question: &ShellQuestion) -> impl Iterator<Item = &str> {
    question
        .permissions
        .iter()
        .map(|asked| asked.permission.as_str())
}

/// What `answer` says to `question`, and the answers to keep. None are kept
/// when the user may be asked again.
fn settled(question: &ShellQuestion, answer: &ShellAnswer) -> (Settled, Option<Answers>) {
    match answer {
        ShellAnswer::Unanswered => (Settled::Unanswered, None),
        // The shell never ran, so nothing is known of it.
        ShellAnswer::Declined if question.first_use => (Settled::Declined, None),
        // An answer kept would say the user agreed to run it.
        ShellAnswer::Declined if question.taken_down.is_some() => (Settled::Declined, None),
        ShellAnswer::Agreed { .. } if question.taken_down.is_some() => (Settled::Agreed, None),
        ShellAnswer::Declined => (Settled::Declined, Some(answers(question, &[]))),
        ShellAnswer::Agreed { allowed } => {
            let answers = answers(question, allowed);
            let agreed =
                question.first_use || answers.values().any(|answer| *answer == Answer::Allowed);
            let settled = match agreed {
                true => Settled::Agreed,
                false => Settled::Declined,
            };
            (settled, Some(answers))
        }
    }
}

/// The answer to each permission `question` asked for: a yes to those
/// `allowed`.
fn answers(question: &ShellQuestion, allowed: &[String]) -> Answers {
    names(question)
        .map(|asked| {
            let answer = match allowed.iter().any(|allowed| allowed == asked) {
                true => Answer::Allowed,
                false => Answer::Refused,
            };
            (asked.to_string(), answer)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc::{channel, Receiver};

    use domicile_protocol::ShellPublisher;
    use domicile_protocol::Site;

    use super::*;

    /// A desk, what its screen was told to show, and the answers pages heard.
    struct Desk {
        permissions: ShellPermissions,
        shown: Receiver<Option<Question>>,
    }

    fn desk() -> Desk {
        let (show, shown) = channel();
        Desk {
            permissions: ShellPermissions::new(ShellAnswers::default(), move |question| {
                show.send(question).expect("the test listens");
            }),
            shown,
        }
    }

    impl Desk {
        fn ask(
            &self,
            asker: Asker,
            shell: &ShellPackage,
            permission: impl Into<Wanted>,
        ) -> Receiver<Settled> {
            let (settle, settled) = channel();
            self.permissions.ask(
                asker,
                shell,
                &permission.into(),
                Some("For the Record button".into()),
                Box::new(move |settled| {
                    // A test may not care.
                    let _ = settle.send(settled);
                }),
            );
            settled
        }

        fn ask_to_run(&self, shell: &ShellPackage) -> Receiver<Settled> {
            let (settle, settled) = channel();
            self.permissions.ask_to_run(
                1,
                shell,
                true,
                Box::new(move |answer| {
                    // A test may not care.
                    let _ = settle.send(answer);
                }),
            );
            settled
        }

        fn ask_to_leave(&self, shell: &ShellPackage, why: &str) -> Receiver<Settled> {
            let (settle, settled) = channel();
            self.permissions.ask_to_leave(
                1,
                shell,
                why.into(),
                Box::new(move |answer| settle.send(answer).expect("the test listens")),
            );
            settled
        }

        /// The question shown last, if the screen is up.
        fn on_the_screen(&self) -> Option<ShellQuestion> {
            match self.shown.try_iter().last().expect("the screen changed") {
                Some(Question::Shell(question)) => Some(question),
                Some(Question::Folder(question)) => panic!("asks for a folder: {question:?}"),
                None => None,
            }
        }

        /// Have `shell` ask for a folder, and hear what it is given.
        fn ask_for_folder(
            &self,
            asker: Asker,
            shell: &ShellPackage,
            home: &Path,
        ) -> Result<Receiver<Option<String>>, String> {
            let (give, given) = channel();
            self.permissions
                .ask_for_folder(
                    asker,
                    shell,
                    Some("Pictures for your desktop".into()),
                    home,
                    Box::new(move |folder| give.send(folder).expect("the test listens")),
                )
                .map(|()| given)
        }

        /// The folder question shown last.
        fn folder_on_the_screen(&self) -> FolderQuestion {
            match self.shown.try_iter().last() {
                Some(Some(Question::Folder(question))) => *question,
                other => panic!("asks for no folder: {other:?}"),
            }
        }

        /// Ask for a folder and pick `path`.
        fn pick(&self, shell: &ShellPackage, path: &Path) -> Option<String> {
            let home = path.parent().expect("in a home");
            let given = self.ask_for_folder(1, shell, home).expect("asked");
            let id = self.folder_on_the_screen().request.id;
            // Fails only for want of a file to save in.
            let _ = self.permissions.folder_answered(id, picks(path));
            given.try_recv().expect("an answer")
        }

        fn answer(&self, id: u32, answer: ShellAnswer) {
            self.permissions
                .answered(id, answer)
                .unwrap_or_else(|why| panic!("{why}"))
                .settle();
        }

        fn unchanged(&self) -> bool {
            self.shown.try_recv().is_err()
        }
    }

    fn harborline() -> ShellPublisher {
        ShellPublisher {
            repository: Some("github.com/harborline/harbor-shell".into()),
        }
    }

    fn harbor() -> ShellPackage {
        ShellPackage {
            spec: "github:harbor/shell".into(),
            name: Some("Harbor".into()),
            bundled: false,
            permissions: Some(vec![
                Permission::Sound,
                Permission::Screen,
                Permission::Files,
            ]),
            sites: vec![],
            publisher: Some(harborline()),
            reasons: [(Permission::Screen, "For the Record button".into())].into(),
        }
    }

    /// One that uses Gmail as the user.
    fn tide() -> ShellPackage {
        ShellPackage {
            permissions: Some(vec![Permission::Sound]),
            sites: vec![ListedSite {
                site: gmail(),
                reason: Some("For the unread count".into()),
            }],
            ..ShellPackage::unlisted("github:tide/pool")
        }
    }

    fn gmail() -> Site {
        Site::try_from("https://mail.example.com".to_string()).expect("a site")
    }

    fn on_gmail(permission: Permission) -> Wanted {
        Wanted {
            permission,
            site: Some(gmail()),
        }
    }

    fn agreed(permission: &str) -> ShellAnswer {
        ShellAnswer::Agreed {
            allowed: vec![permission.into()],
        }
    }

    /// What `ask_to_run` settles as, once the user answers.
    fn run(desk: &Desk, shell: &ShellPackage) -> Receiver<Settled> {
        let (settle, settled) = channel();
        let settle = Box::new(move |answer| {
            // A test may not care.
            let _ = settle.send(answer);
        });
        desk.permissions.ask_to_run(1, shell, false, settle);
        settled
    }

    /// `harbor-shell` at `version`, which lists `permissions`.
    fn release(version: &str, permissions: Vec<Permission>) -> ShellPackage {
        ShellPackage {
            spec: format!("harbor-shell@{version}"),
            permissions: Some(permissions),
            ..harbor()
        }
    }

    /// Answer what is on the screen, and give what it asked.
    fn answer(desk: &Desk, answer: ShellAnswer) -> ShellQuestion {
        let asked = desk.permissions.asking().expect("a question");
        let answered = desk.permissions.answered(asked.id, answer);
        for (_, settle) in answered.expect("it is asked").waiting {
            settle(Settled::Declined);
        }
        asked
    }

    fn allowing(permission: Permission) -> ShellAnswer {
        ShellAnswer::Agreed {
            allowed: vec![permission.to_string()],
        }
    }

    #[test]
    fn an_update_asks_only_about_what_the_user_never_answered() {
        let desk = desk();
        let first = release("2.4.0", vec![Permission::Screen, Permission::Files]);
        run(&desk, &first);
        assert!(answer(&desk, allowing(Permission::Screen)).first_use);

        let same = release("2.5.0", vec![Permission::Files, Permission::Screen]);
        assert_eq!(run(&desk, &same).try_recv(), Ok(Settled::Agreed));
        assert!(desk.permissions.allows(&same, Permission::Screen));
        assert!(
            !desk.permissions.allows(&same, Permission::Files),
            "off stays off"
        );

        let mut listed = vec![Permission::Screen, Permission::Files];
        listed.extend([Permission::Sound, Permission::Dbus, Permission::Programs]);
        let more = release("3.0.0", listed);
        let settled = run(&desk, &more);
        let asked = answer(&desk, allowing(Permission::Dbus));
        assert!(!asked.first_use);
        assert_eq!(names(&asked).collect::<Vec<_>>(), ["dbus"]);
        assert!(settled.try_recv().is_err(), "one is left to ask");
        let asked = answer(&desk, ShellAnswer::Declined);
        assert_eq!(names(&asked).collect::<Vec<_>>(), ["programs"]);
        assert_eq!(settled.try_recv(), Ok(Settled::Agreed));
        assert!(desk.permissions.allows(&more, Permission::Dbus));
        assert!(!desk.permissions.allows(&more, Permission::Programs));
        assert_eq!(run(&desk, &more).try_recv(), Ok(Settled::Agreed));
    }

    #[test]
    fn an_update_that_reaches_more_sites_asks_and_one_that_reaches_fewer_does_not() {
        let desk = desk();
        let on = |sites: &[&str]| ShellPackage {
            sites: sites
                .iter()
                .map(|site| ListedSite {
                    site: Site::try_from(site.to_string()).expect("a site"),
                    reason: None,
                })
                .collect(),
            ..release("1.0.0", vec![])
        };
        run(&desk, &on(&["https://a.example"]));
        let reads = |site: &str| ShellAnswer::Agreed {
            allowed: vec![format!("signed-in-pages{site}")],
        };
        answer(&desk, reads(" https://a.example"));
        run(&desk, &on(&["https://a.example", "https://b.example"]));
        let asked = answer(&desk, ShellAnswer::Declined);
        assert_eq!(
            names(&asked).collect::<Vec<_>>(),
            ["signed-in-pages https://b.example"]
        );
        run(&desk, &release("2.0.0", vec![Permission::SignedInPages]));
        let asked = answer(&desk, reads(""));
        assert_eq!(names(&asked).collect::<Vec<_>>(), ["signed-in-pages"]);
        let fewer = on(&["https://c.example"]);
        assert_eq!(run(&desk, &fewer).try_recv(), Ok(Settled::Agreed));
        assert_eq!(desk.permissions.allowed_on_sites(&fewer), fewer.sites);
    }

    #[test]
    fn a_version_from_another_publisher_is_new_and_gets_nothing_the_old_one_had() {
        let publishers = [
            None,
            Some(ShellPublisher { repository: None }),
            Some(ShellPublisher {
                repository: Some("github.com/else/where".into()),
            }),
        ];
        for publisher in publishers {
            let desk = desk();
            let first = release("2.4.0", vec![Permission::Screen]);
            run(&desk, &first);
            answer(&desk, allowing(Permission::Screen));
            let other = ShellPackage {
                publisher,
                ..release("2.5.0", vec![Permission::Screen, Permission::Files])
            };
            let _settled = run(&desk, &other);
            let asked = answer(&desk, allowing(Permission::Files));
            assert!(asked.first_use);
            assert!(!desk.permissions.allows(&other, Permission::Screen));
        }
    }

    #[test]
    fn a_tag_that_moves_to_another_publisher_is_new_and_gets_nothing_the_old_one_had() {
        for spec in ["harbor-shell", "harbor-shell@latest"] {
            let desk = desk();
            let by = |publisher| ShellPackage {
                spec: spec.into(),
                publisher,
                ..release("1.0.0", vec![Permission::Screen])
            };
            run(&desk, &by(Some(harborline())));
            answer(&desk, allowing(Permission::Screen));
            let same = run(&desk, &by(Some(harborline())));
            assert_eq!(same.try_recv(), Ok(Settled::Agreed));
            for publisher in [None, Some(ShellPublisher { repository: None })] {
                let other = by(publisher);
                let _settled = run(&desk, &other);
                assert!(desk.permissions.asking().expect("a question").first_use);
                assert!(!desk.permissions.allows(&other, Permission::Screen));
                desk.permissions.withdraw(1);
            }
        }
    }

    #[test]
    fn a_version_nobody_can_tell_the_publisher_of_does_not_follow_one_they_can() {
        let desk = desk();
        let by = |version: &str, publisher| ShellPackage {
            publisher: Some(publisher),
            ..release(version, vec![Permission::Screen])
        };
        let unknown = ShellPublisher { repository: None };
        run(&desk, &by("1.0.0", unknown.clone()));
        answer(&desk, allowing(Permission::Screen));
        let next = run(&desk, &by("1.1.0", unknown.clone()));
        assert_eq!(next.try_recv(), Ok(Settled::Agreed));
        run(&desk, &by("2.0.0", harborline()));
        assert!(answer(&desk, allowing(Permission::Screen)).first_use);
        run(&desk, &by("3.0.0", unknown));
        assert!(desk.permissions.asking().expect("a question").first_use);
    }

    #[test]
    fn a_running_shell_gets_nothing_the_user_gives_another_publishers_of_its_name() {
        let desk = desk();
        let running = release("2.4.0", vec![Permission::Screen, Permission::Files]);
        run(&desk, &running);
        answer(&desk, allowing(Permission::Files));
        let other = ShellPackage {
            publisher: Some(ShellPublisher { repository: None }),
            ..release("2.5.0", vec![Permission::Screen, Permission::Dbus])
        };
        run(&desk, &other);
        answer(&desk, allowing(Permission::Screen));
        assert!(desk.permissions.allows(&other, Permission::Screen));
        assert_eq!(desk.permissions.allowed(&running), Some(vec![]));

        let folder = std::env::temp_dir().canonicalize().expect("a folder");
        let given = folder.display().to_string();
        let mut state = desk.permissions.0.lock().unwrap();
        // Nowhere to save it, which it says.
        let _ = state.answers.give_folder(&other.spec, given);
        drop(state);
        assert!(desk.permissions.gave(&other, &folder));
        assert!(!desk.permissions.gave(&running, &folder));

        let (settle, settled) = channel();
        let settle = Box::new(move |answer| settle.send(answer).expect("a listener"));
        let dbus = Permission::Dbus.into();
        desk.permissions.ask(2, &running, &dbus, None, settle);
        assert_eq!(settled.try_recv(), Ok(Settled::Declined));
        let asked = desk
            .permissions
            .ask_for_folder(2, &running, None, &folder, Box::new(|_| ()));
        assert!(asked.is_err());
        assert_eq!(desk.permissions.asking(), None);
    }

    #[test]
    fn every_site_turned_off_is_off_for_one_an_earlier_version_had() {
        let desk = desk();
        let one = ShellPackage {
            sites: vec![ListedSite {
                site: Site::try_from("https://a.example".to_string()).expect("a site"),
                reason: None,
            }],
            ..release("1.0.0", vec![])
        };
        let allowed = |name: &str| ShellAnswer::Agreed {
            allowed: vec![name.into()],
        };
        run(&desk, &one);
        answer(&desk, allowed("signed-in-pages https://a.example"));
        let every = release("2.0.0", vec![Permission::SignedInPages]);
        run(&desk, &every);
        answer(&desk, allowed("signed-in-pages"));
        // Nowhere to save it, which it says.
        let _ = desk
            .permissions
            .set(&change(&every.spec, Permission::SignedInPages, false), &[]);
        assert_eq!(desk.permissions.allowed_on_sites(&one), []);
    }

    #[test]
    fn an_update_that_lists_many_sites_is_asked_about_once() {
        let desk = desk();
        let on = |version: &str, sites: usize| ShellPackage {
            sites: (0..sites)
                .map(|site| ListedSite {
                    site: Site::try_from(format!("https://{site}.example")).expect("a site"),
                    reason: None,
                })
                .collect(),
            ..release(version, vec![])
        };
        run(&desk, &on("1.0.0", 0));
        answer(&desk, ShellAnswer::Agreed { allowed: vec![] });
        run(&desk, &on("1.1.0", MOST_ONE_BY_ONE));
        for _ in 0..MOST_ONE_BY_ONE {
            let asked = answer(&desk, ShellAnswer::Declined);
            assert_eq!((asked.first_use, names(&asked).count()), (false, 1));
        }
        let many = on("2.0.0", 500);
        let settled = run(&desk, &many);
        let asked = answer(&desk, ShellAnswer::Declined);
        assert_eq!((asked.first_use, names(&asked).count()), (true, 500));
        assert_eq!(settled.try_recv(), Ok(Settled::Declined));
        assert_eq!(desk.permissions.asking(), None);
    }

    #[test]
    fn settings_lists_an_updated_shell_once() {
        let desk = desk();
        run(&desk, &release("2.4.0", vec![Permission::Screen]));
        answer(&desk, allowing(Permission::Screen));
        let now = release("2.5.0", vec![Permission::Screen]);
        let known = desk.permissions.known(std::slice::from_ref(&now));
        let shells: Vec<_> = known.iter().map(|shell| shell.spec.as_str()).collect();
        assert_eq!(shells, [now.spec.as_str()]);
        let change = change(&now.spec, Permission::Screen, false);
        let unsaved = desk
            .permissions
            .set(&change, &[])
            .expect_err("nowhere to save it");
        assert!(
            unsaved.starts_with("it holds until you restart"),
            "{unsaved}"
        );
        assert!(!desk.permissions.allows(&now, Permission::Screen));
    }

    #[test]
    fn a_shell_may_use_what_is_everyday_and_what_the_user_allowed() {
        let desk = desk();
        assert!(desk.permissions.allows(&harbor(), Permission::Sound));
        assert!(!desk.permissions.allows(&harbor(), Permission::Screen));
        assert!(!desk.permissions.allows(&harbor(), Permission::Network));

        let settled = desk.ask(1, &harbor(), Permission::Screen);
        let question = desk.on_the_screen().expect("a question");
        assert_eq!(
            question,
            ShellQuestion {
                id: question.id,
                name: "Harbor".into(),
                shell: "github:harbor/shell".into(),
                publisher: None,
                first_use: false,
                starting: false,
                permissions: vec![AskedPermission {
                    permission: "screen".into(),
                    reason: Some("For the Record button".into()),
                }],
                everyday: vec![],
                taken_down: None,
            }
        );
        assert!(settled.try_recv().is_err(), "nobody answered yet");

        desk.answer(question.id, agreed("screen"));
        assert_eq!(settled.try_recv(), Ok(Settled::Agreed));
        assert_eq!(desk.on_the_screen(), None);
        assert_eq!(
            desk.permissions.allowed(&harbor()),
            Some(vec![Permission::Sound, Permission::Screen])
        );
    }

    #[test]
    fn a_refused_shell_is_told_no_without_another_question() {
        let desk = desk();
        let settled = desk.ask(1, &harbor(), Permission::Screen);
        let id = desk.on_the_screen().expect("a question").id;
        desk.answer(id, ShellAnswer::Declined);
        assert_eq!(settled.try_recv(), Ok(Settled::Declined));
        assert_eq!(desk.on_the_screen(), None);

        assert_eq!(
            desk.ask(1, &harbor(), Permission::Screen).try_recv(),
            Ok(Settled::Declined)
        );
        assert!(desk.unchanged(), "the user was asked again");
    }

    #[test]
    fn a_question_that_went_unanswered_may_be_asked_again() {
        let desk = desk();
        let settled = desk.ask(1, &harbor(), Permission::Screen);
        let id = desk.on_the_screen().expect("a question").id;
        desk.answer(id, ShellAnswer::Unanswered);
        assert_eq!(settled.try_recv(), Ok(Settled::Unanswered));

        desk.ask(1, &harbor(), Permission::Screen);
        assert_ne!(desk.on_the_screen().expect("a question").id, id);
    }

    #[test]
    fn the_user_says_whether_to_leave_a_shell_that_was_taken_down() {
        let desk = desk();
        for (answer, settled) in [
            (ShellAnswer::Declined, Settled::Declined),
            (ShellAnswer::Agreed { allowed: vec![] }, Settled::Agreed),
        ] {
            let heard = desk.ask_to_leave(&harbor(), "It copied.");
            let question = desk.on_the_screen().expect("a question");
            assert_eq!(
                question,
                ShellQuestion {
                    id: question.id,
                    name: "Harbor".into(),
                    shell: "github:harbor/shell".into(),
                    publisher: None,
                    first_use: false,
                    starting: false,
                    permissions: vec![],
                    everyday: vec![],
                    taken_down: Some("It copied.".into()),
                }
            );
            desk.answer(question.id, answer);
            assert_eq!(heard.try_recv(), Ok(settled));
            assert_eq!(desk.on_the_screen(), None);
        }
        // Neither answer lets it run unasked, or says what it may do.
        assert_eq!(desk.permissions.known(&[]), []);
    }

    #[test]
    fn a_shell_that_comes_with_domicile_or_has_no_list_is_never_asked_about() {
        let desk = desk();
        let bundled = ShellPackage {
            bundled: true,
            ..harbor()
        };
        assert!(desk.permissions.allows(&bundled, Permission::Files));
        assert!(!desk.permissions.allows(&bundled, Permission::Dbus));

        let without = ShellPackage {
            permissions: None,
            ..harbor()
        };
        assert!(desk.permissions.allows(&without, Permission::Dbus));
        assert_eq!(desk.permissions.allowed(&without), None);
    }

    #[test]
    fn questions_are_asked_one_at_a_time() {
        let desk = desk();
        desk.ask(1, &harbor(), Permission::Screen);
        let first = desk.on_the_screen().expect("a question");
        desk.ask(1, &harbor(), Permission::Files);
        assert!(desk.unchanged(), "a second question took the first's place");

        assert_eq!(
            desk.permissions
                .answered(first.id + 1, agreed("files"))
                .err(),
            Some(format!("no question {} is being asked", first.id + 1)),
            "one not on the screen was answered"
        );
        desk.answer(first.id, agreed("screen"));
        let second = desk.on_the_screen().expect("the next question");
        assert_eq!(second.permissions[0].permission, "files");
    }

    #[test]
    fn a_question_asked_twice_is_one_question() {
        let desk = desk();
        let one = desk.ask(1, &harbor(), Permission::Screen);
        let two = desk.ask(2, &harbor(), Permission::Screen);
        let id = desk.on_the_screen().expect("a question").id;
        desk.answer(id, agreed("screen"));
        assert_eq!(
            (one.try_recv(), two.try_recv()),
            (Ok(Settled::Agreed), Ok(Settled::Agreed))
        );
        assert_eq!(desk.on_the_screen(), None);
    }

    #[test]
    fn a_question_goes_with_the_page_that_asked() {
        let desk = desk();
        desk.ask(1, &harbor(), Permission::Screen);
        desk.ask(2, &harbor(), Permission::Files);
        desk.on_the_screen();

        desk.permissions.withdraw(1);
        let next = desk.on_the_screen().expect("the other page's question");
        assert_eq!(next.permissions[0].permission, "files");
        desk.permissions.withdraw(1);
        assert!(desk.unchanged(), "a page that asked nothing changed it");
        desk.permissions.withdraw(2);
        assert_eq!(desk.on_the_screen(), None);
    }

    #[test]
    fn nothing_is_asked_while_the_desktop_is_locked() {
        let desk = desk();
        desk.ask(1, &harbor(), Permission::Screen);
        let question = desk.on_the_screen();
        desk.permissions.locked(true);
        assert_eq!(desk.on_the_screen(), None);
        assert_eq!(desk.permissions.asking(), None);

        desk.permissions.locked(false);
        assert_eq!(desk.on_the_screen(), question);
        assert_eq!(desk.permissions.asking(), question);
    }

    #[test]
    fn a_shell_is_asked_about_once_before_it_runs() {
        let desk = desk();
        let settled = desk.ask_to_run(&harbor());
        let question = desk.on_the_screen().expect("a question");
        assert_eq!(
            question,
            ShellQuestion {
                id: question.id,
                name: "Harbor".into(),
                shell: "github:harbor/shell".into(),
                publisher: Some(harborline()),
                first_use: true,
                starting: true,
                permissions: vec![
                    AskedPermission {
                        permission: "screen".into(),
                        reason: Some("For the Record button".into()),
                    },
                    AskedPermission {
                        permission: "files".into(),
                        reason: None,
                    },
                ],
                everyday: vec!["sound".into()],
                taken_down: None,
            }
        );
        assert!(settled.try_recv().is_err(), "nobody answered yet");

        desk.answer(question.id, agreed("screen"));
        assert_eq!(settled.try_recv(), Ok(Settled::Agreed));
        assert_eq!(desk.on_the_screen(), None);
        assert!(desk.permissions.allows(&harbor(), Permission::Screen));
        assert!(!desk.permissions.allows(&harbor(), Permission::Files));

        assert_eq!(desk.ask_to_run(&harbor()).try_recv(), Ok(Settled::Agreed));
        assert_eq!(
            desk.ask(1, &harbor(), Permission::Files).try_recv(),
            Ok(Settled::Declined),
            "what the user left off is asked for again"
        );
        assert!(desk.unchanged(), "the user was asked again");
    }

    #[test]
    fn a_shell_the_user_agreed_to_with_everything_off_runs() {
        let desk = desk();
        let settled = desk.ask_to_run(&harbor());
        let id = desk.on_the_screen().expect("a question").id;
        desk.answer(id, ShellAnswer::Agreed { allowed: vec![] });
        assert_eq!(settled.try_recv(), Ok(Settled::Agreed));
    }

    #[test]
    fn a_shell_that_wants_nothing_more_is_still_asked_about() {
        let desk = desk();
        let plain = ShellPackage {
            permissions: Some(vec![Permission::Sound]),
            ..harbor()
        };
        let settled = desk.ask_to_run(&plain);
        let question = desk.on_the_screen().expect("a question");
        assert_eq!(question.permissions, vec![]);
        desk.answer(question.id, ShellAnswer::Agreed { allowed: vec![] });
        assert_eq!(settled.try_recv(), Ok(Settled::Agreed));
        assert_eq!(desk.ask_to_run(&plain).try_recv(), Ok(Settled::Agreed));
    }

    #[test]
    fn a_shell_the_user_kept_out_is_asked_about_the_next_time() {
        for (answer, heard) in [
            (ShellAnswer::Declined, Settled::Declined),
            (ShellAnswer::Unanswered, Settled::Unanswered),
        ] {
            let desk = desk();
            let settled = desk.ask_to_run(&harbor());
            let id = desk.on_the_screen().expect("a question").id;
            desk.answer(id, answer);
            assert_eq!(settled.try_recv(), Ok(heard));
            assert_eq!(desk.on_the_screen(), None);

            desk.ask_to_run(&harbor());
            assert!(desk.on_the_screen().is_some());
        }
    }

    #[test]
    fn a_shell_that_comes_with_domicile_runs_unasked() {
        let desk = desk();
        let bundled = ShellPackage {
            bundled: true,
            ..harbor()
        };
        assert_eq!(desk.ask_to_run(&bundled).try_recv(), Ok(Settled::Agreed));
        assert!(desk.unchanged());
    }

    fn picks(path: &Path) -> PortalAnswer {
        PortalAnswer::FileChooser(FileChooserAnswer {
            paths: vec![path.to_string_lossy().into_owned()],
            choices: BTreeMap::new(),
            current_filter: None,
        })
    }

    /// A home with `Lake/boat.jpg`, `Lake2/` and `Lake/out`, a link to `Lake2`.
    fn home() -> tempfile::TempDir {
        let home = tempfile::tempdir().expect("a directory");
        for folder in ["Lake", "Lake2"] {
            std::fs::create_dir(home.path().join(folder)).expect("made");
        }
        std::fs::write(home.path().join("Lake/boat.jpg"), "a boat").expect("written");
        std::os::unix::fs::symlink(home.path().join("Lake2"), home.path().join("Lake/out"))
            .expect("linked");
        home
    }

    #[test]
    fn a_shell_reads_the_folder_the_user_picked_and_no_other() {
        let desk = desk();
        let home = home();
        let lake = home.path().join("Lake");
        assert!(!desk.permissions.gave(&harbor(), &lake));

        let given = desk.pick(&harbor(), &lake).expect("a folder");
        assert_eq!(desk.permissions.folders(&harbor().spec), [given]);

        let gave = |path: &str| desk.permissions.gave(&harbor(), &home.path().join(path));
        assert!(gave("Lake"));
        assert!(gave("Lake/boat.jpg"));
        assert!(gave("Lake2/../Lake/boat.jpg"));
        assert!(!gave("Lake2"));
        assert!(!gave("Lake/../Lake2"));
        assert!(!gave("Lake/out"), "a link leads out of it");
        assert!(!gave("Lake/gone.jpg"));
        assert!(!desk.permissions.gave(&harbor(), Path::new("Lake")));

        let other = ShellPackage::unlisted("github:tide/pool");
        assert!(!desk.permissions.gave(&other, &lake));
    }

    #[test]
    fn a_folder_question_says_who_asks_and_why() {
        let desk = desk();
        desk.ask_for_folder(1, &harbor(), Path::new("/home/ada"))
            .expect("asked");
        let FolderQuestion { name, request, .. } = desk.folder_on_the_screen();
        assert_eq!(name, "Harbor");
        assert_eq!(request.app_id, "github:harbor/shell");
        assert!(ShellPermissions::is_for_a_folder(request.id));
        let PortalKind::FileChooser(dialog) = request.kind else {
            panic!("no file dialog: {:?}", request.kind);
        };
        assert_eq!(dialog.title, "Pictures for your desktop");
        assert!(dialog.directory);
        assert!(!dialog.multiple);
    }

    #[test]
    fn a_folder_waits_its_turn_and_goes_with_the_page_that_asked() {
        let desk = desk();
        desk.ask(1, &harbor(), Permission::Screen);
        let question = desk.on_the_screen().expect("a question");
        let given = desk
            .ask_for_folder(2, &harbor(), Path::new("/home/ada"))
            .expect("asked");
        assert!(desk.unchanged());
        assert!(desk
            .permissions
            .answered(FOLDER_IDS + 2, ShellAnswer::Declined)
            .is_err());
        desk.answer(question.id, ShellAnswer::Declined);
        desk.folder_on_the_screen();

        desk.permissions.withdraw(2);
        assert_eq!(desk.on_the_screen(), None);
        assert!(given.try_recv().is_err());
    }

    #[test]
    fn a_folder_that_is_gone_or_a_file_is_not_given() {
        let desk = desk();
        let home = home();
        assert_eq!(desk.pick(&harbor(), &home.path().join("Gone")), None);
        assert_eq!(
            desk.pick(&harbor(), &home.path().join("Lake/boat.jpg")),
            None
        );
        assert!(desk.permissions.folders(&harbor().spec).is_empty());
    }

    #[test]
    fn a_folder_with_the_whole_home_in_it_is_not_given() {
        let desk = desk();
        let home = home();
        for folder in [
            home.path(),
            home.path().parent().expect("one"),
            Path::new("/"),
        ] {
            let given = desk
                .ask_for_folder(1, &harbor(), home.path())
                .expect("asked");
            let id = desk.folder_on_the_screen().request.id;
            desk.permissions
                .folder_answered(id, picks(folder))
                .expect("nothing to save");
            assert_eq!(given.try_recv(), Ok(None), "{folder:?}");
        }
    }

    #[test]
    fn a_shell_may_not_ask_after_three_noes_in_a_row() {
        let desk = desk();
        let home = home();
        let answers = |answer: PortalAnswer| {
            let given = desk
                .ask_for_folder(1, &harbor(), Path::new("/home/ada"))
                .expect("asked");
            let id = desk.folder_on_the_screen().request.id;
            // Fails only for want of a file to save in.
            let _ = desk.permissions.folder_answered(id, answer);
            given.try_recv().expect("an answer")
        };
        for _ in 0..2 {
            assert_eq!(answers(PortalAnswer::Canceled), None);
        }
        // The screen failed: that is no answer of the user's.
        assert_eq!(answers(PortalAnswer::Refused), None);
        assert!(answers(picks(&home.path().join("Lake"))).is_some());
        for _ in 0..3 {
            assert_eq!(answers(PortalAnswer::Canceled), None);
        }

        let why = desk
            .ask_for_folder(1, &harbor(), Path::new("/home/ada"))
            .expect_err("refused");
        assert!(why.contains("3 times"), "{why}");
        let other = ShellPackage::unlisted("github:tide/pool");
        assert!(desk
            .ask_for_folder(1, &other, Path::new("/home/ada"))
            .is_ok());
    }

    #[test]
    fn settings_lists_a_shells_folders_and_takes_one_back() {
        let desk = desk();
        let home = home();
        let lake = home.path().join("Lake");
        let given = desk.pick(&harbor(), &lake).expect("a folder");

        assert_eq!(
            desk.permissions.known(&[harbor()])[0].folders,
            std::slice::from_ref(&given)
        );
        let known = desk.permissions.known(&[]);
        assert_eq!(known.len(), 1, "one that ran before is listed too");
        assert_eq!(known[0].folders, std::slice::from_ref(&given));

        desk.permissions
            .set(
                &ShellPermissionChange::TakeFolder {
                    shell: harbor().spec,
                    folder: given,
                },
                &[harbor()],
            )
            .expect_err("nowhere to save it");
        assert!(!desk.permissions.gave(&harbor(), &lake));
        assert!(desk.permissions.known(&[]).is_empty());
    }

    fn change(shell: &str, permission: Permission, allowed: bool) -> ShellPermissionChange {
        ShellPermissionChange::Switch {
            shell: shell.into(),
            permission,
            site: None,
            allowed,
        }
    }

    fn switched(permission: Permission, allowed: bool) -> PermissionSwitch {
        PermissionSwitch {
            permission,
            site: None,
            allowed,
        }
    }

    #[test]
    fn settings_lists_the_running_shell_then_the_others_agreed_to() {
        let desk = desk();
        let _ = desk.ask_to_run(&harbor());
        let id = desk.on_the_screen().expect("asked").id;
        desk.answer(id, agreed("screen"));
        let running = ShellPackage {
            bundled: true,
            ..ShellPackage::unlisted("@domicile-desktop/manganese")
        };

        // Two pages of one shell are one shell.
        let known = desk.permissions.known(&[running.clone(), running]);
        assert_eq!(
            known
                .iter()
                .map(|shell| (shell.spec.as_str(), shell.running, shell.bundled))
                .collect::<Vec<_>>(),
            [
                ("@domicile-desktop/manganese", true, true),
                ("github:harbor/shell", false, false),
            ]
        );
        assert_eq!(known[0].permissions, []);
        assert!(known[1]
            .permissions
            .contains(&switched(Permission::Screen, true)));
    }

    #[test]
    fn settings_changes_what_a_running_shell_may_use_at_once() {
        let desk = desk();
        let shell = harbor();
        let _ = desk.ask_to_run(&shell);
        let id = desk.on_the_screen().expect("asked").id;
        desk.answer(id, agreed("screen"));

        // Nowhere to save it, which it says; it holds all the same.
        let set = desk.permissions.set(
            &change(&shell.spec, Permission::Screen, false),
            std::slice::from_ref(&shell),
        );
        assert!(set.is_err_and(|why| why.starts_with("it holds until you restart")));
        assert!(!desk.permissions.allows(&shell, Permission::Screen));
        assert!(desk.permissions.known(&[shell])[0]
            .permissions
            .contains(&switched(Permission::Screen, false)));
    }

    #[test]
    fn settings_cannot_answer_for_a_shell_the_user_never_agreed_to() {
        let desk = desk();
        let set = desk.permissions.set(
            &change("github:harbor/shell", Permission::Screen, true),
            &[],
        );
        assert!(set.is_err());
        assert_eq!(desk.permissions.known(&[]), []);
    }

    fn manganese() -> ShellPackage {
        ShellPackage {
            spec: "manganese".into(),
            bundled: true,
            ..harbor()
        }
    }

    /// The desk of a user who agreed to run Harbor with nothing switched on.
    fn desk_with_harbor() -> Desk {
        let desk = desk();
        let _ = desk.ask_to_run(&harbor());
        let id = desk.on_the_screen().expect("asked").id;
        desk.answer(id, ShellAnswer::Agreed { allowed: vec![] });
        assert!(desk.on_the_screen().is_none());
        desk
    }

    /// The shell draws Settings' window, so the press may not be meant.
    #[test]
    fn settings_asks_before_it_switches_on_what_a_shell_on_the_desk_may_have_pressed() {
        let desk = desk_with_harbor();
        let on = change(&harbor().spec, Permission::Files, true);
        assert_eq!(desk.permissions.set(&on, &[harbor()]), Ok(()));
        assert!(!desk.permissions.allows(&harbor(), Permission::Files));

        // Whichever page goes, the question stays.
        desk.permissions.withdraw(1);
        let question = desk.on_the_screen().expect("a question");
        assert_eq!(question.name, "Harbor");
        assert_eq!(names(&question).collect::<Vec<_>>(), ["files"]);
        desk.answer(question.id, agreed("files"));
        assert!(desk.permissions.allows(&harbor(), Permission::Files));
    }

    #[test]
    fn settings_switches_on_at_once_under_domiciles_own_shell() {
        let desk = desk_with_harbor();
        let on = change(&harbor().spec, Permission::Files, true);
        // Nowhere to save it.
        assert!(desk.permissions.set(&on, &[manganese()]).is_err());
        assert!(desk.permissions.allows(&harbor(), Permission::Files));
        assert!(desk.unchanged());
    }

    #[test]
    fn a_shell_is_asked_about_each_site_it_lists() {
        let desk = desk();
        assert_eq!(desk.permissions.allowed_on_sites(&tide()), []);

        let _ = desk.ask_to_run(&tide());
        let question = desk.on_the_screen().expect("a question");
        let asked = |permission: &str| AskedPermission {
            permission: permission.into(),
            reason: Some("For the unread count".into()),
        };
        assert_eq!(
            question.permissions,
            [asked("signed-in-pages https://mail.example.com")]
        );

        desk.answer(
            question.id,
            agreed("signed-in-pages https://mail.example.com"),
        );
        assert_eq!(
            desk.permissions.allowed_on_sites(&tide()),
            [ListedSite {
                site: gmail(),
                reason: None,
            }]
        );
        assert!(
            !desk.permissions.allows(&tide(), Permission::SignedInPages),
            "one site's answer let it use every site"
        );
    }

    /// Two answers could contradict each other, and only one would count.
    #[test]
    fn one_for_every_site_is_not_asked_about_again_for_one() {
        let desk = desk();
        let tide = ShellPackage {
            permissions: Some(vec![Permission::SignedInPages]),
            ..tide()
        };
        let _ = desk.ask_to_run(&tide);
        let question = desk.on_the_screen().expect("a question");
        assert_eq!(names(&question).collect::<Vec<_>>(), ["signed-in-pages"]);
        let use_it = on_gmail(Permission::SignedInPages);
        assert_eq!(
            tide.listing(&use_it),
            Some(Permission::SignedInPages.into())
        );
    }

    #[test]
    fn a_running_shell_asks_for_one_site() {
        let desk = desk();
        let settled = desk.ask(1, &tide(), on_gmail(Permission::SignedInPages));
        let question = desk.on_the_screen().expect("a question");
        assert_eq!(
            question.permissions[0].permission,
            "signed-in-pages https://mail.example.com"
        );
        desk.answer(
            question.id,
            agreed("signed-in-pages https://mail.example.com"),
        );
        assert_eq!(settled.try_recv(), Ok(Settled::Agreed));
        assert_eq!(
            desk.ask(1, &tide(), on_gmail(Permission::SignedInPages))
                .try_recv(),
            Ok(Settled::Agreed)
        );
    }

    #[test]
    fn a_bundled_shell_has_the_sites_it_lists() {
        let bundled = ShellPackage {
            bundled: true,
            ..tide()
        };
        let sites = desk().permissions.allowed_on_sites(&bundled);
        assert_eq!(sites[0].site, gmail());
    }

    #[test]
    fn settings_switches_one_site() {
        let desk = desk();
        let _ = desk.ask_to_run(&tide());
        let id = desk.on_the_screen().expect("asked").id;
        desk.answer(id, agreed("signed-in-pages https://mail.example.com"));
        let uses = |allowed| PermissionSwitch {
            permission: Permission::SignedInPages,
            site: Some(gmail()),
            allowed,
        };
        assert!(desk.permissions.known(&[tide()])[0]
            .permissions
            .contains(&uses(true)));
        assert!(
            desk.permissions.known(&[])[0]
                .permissions
                .contains(&uses(true)),
            "one that ran before is listed too"
        );

        let switch = |allowed| ShellPermissionChange::Switch {
            shell: tide().spec,
            permission: Permission::SignedInPages,
            site: Some(gmail()),
            allowed,
        };
        desk.permissions
            .set(&switch(false), &[tide()])
            .expect_err("nowhere to save it");
        assert_eq!(desk.permissions.allowed_on_sites(&tide()), []);

        // Asked about, for that site alone.
        assert_eq!(desk.permissions.set(&switch(true), &[tide()]), Ok(()));
        let question = desk.on_the_screen().expect("a question");
        assert_eq!(
            names(&question).collect::<Vec<_>>(),
            ["signed-in-pages https://mail.example.com"]
        );
    }
}
