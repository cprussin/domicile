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

use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use domicile_protocol::{
    AskedPermission, KnownShell, Permission, PermissionSwitch, Settled, ShellAnswer, ShellPackage,
    ShellPermissionChange, ShellQuestion,
};

use serde::de::value::{Error as ValueError, StrDeserializer};
use serde::Deserialize;

use crate::shell_answers::{Answer, Answers, ShellAnswers};

/// The page that asks, so its questions go when it does.
pub type Asker = usize;

/// Told what the user answered.
pub type Settle = Box<dyn FnOnce(Settled) + Send>;

/// Shows a question on Domicile's own screen, or takes the screen down.
type Show = Arc<dyn Fn(Option<ShellQuestion>) + Send + Sync>;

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
}

/// A question, and who waits for its answer.
struct Waiting {
    question: ShellQuestion,
    settle: Vec<(Asker, Settle)>,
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
        show: impl Fn(Option<ShellQuestion>) + Send + Sync + 'static,
    ) -> ShellPermissions {
        ShellPermissions(Arc::new(Mutex::new(State {
            answers,
            show: Arc::new(show),
            questions: VecDeque::new(),
            last_id: 0,
            locked: false,
        })))
    }

    /// Go by `answers`, the ones saved before. Called before any shell asks.
    pub fn keep(&self, answers: ShellAnswers) {
        self.0.lock().unwrap().answers = answers;
    }

    /// Whether `shell` may use `permission` now.
    pub fn allows(&self, shell: &ShellPackage, permission: Permission) -> bool {
        shell.lists(permission)
            && (needs_no_answer(shell, permission)
                || self.0.lock().unwrap().answer(shell, permission) == Some(Answer::Allowed))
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

    /// The `running` shells, then the others the user agreed to, with a switch
    /// for each permission they are asked about.
    pub fn known(&self, running: &[ShellPackage]) -> Vec<KnownShell> {
        let mut shells: Vec<KnownShell> = Vec::new();
        for shell in running {
            if !shells.iter().any(|known| known.spec == shell.spec) {
                shells.push(KnownShell {
                    spec: shell.spec.clone(),
                    name: shell.name.clone(),
                    running: true,
                    bundled: shell.bundled,
                    permissions: shell
                        .permissions
                        .iter()
                        .flatten()
                        .filter(|permission| !needs_no_answer(shell, **permission))
                        .map(|&permission| PermissionSwitch {
                            permission,
                            allowed: self.allows(shell, permission),
                        })
                        .collect(),
                });
            }
        }
        let state = self.0.lock().unwrap();
        for (spec, answers) in state.answers.shells() {
            if !shells.iter().any(|known| known.spec == *spec) {
                shells.push(KnownShell {
                    spec: spec.clone(),
                    name: None,
                    running: false,
                    bundled: false,
                    permissions: answers.iter().filter_map(switch).collect(),
                });
            }
        }
        shells
    }

    /// Make the user's `change` from Settings. One that can't be saved holds
    /// until the desktop restarts.
    pub fn set(&self, change: &ShellPermissionChange) -> Result<(), String> {
        let answer = match change.allowed {
            true => Answer::Allowed,
            false => Answer::Refused,
        };
        let answers = Answers::from([(change.permission.to_string(), answer)]);
        let mut state = self.0.lock().unwrap();
        // An answer is also what lets a shell run unasked.
        if !state.answers.shells().contains_key(&change.shell) {
            return Err(format!("{} is no shell you agreed to run", change.shell));
        }
        state
            .answers
            .record(&change.shell, answers)
            .map_err(|why| format!("it holds until you restart, but could not be saved: {why}"))
    }

    /// Ask the user to let `shell` run, and for what it lists beyond the
    /// everyday, giving its reasons. `settle` hears the answer, at once when
    /// they agreed before or are never asked. `starting` is whether no other
    /// shell is in use.
    pub fn ask_to_run(&self, asker: Asker, shell: &ShellPackage, starting: bool, settle: Settle) {
        let mut state = self.0.lock().unwrap();
        if shell.bundled || state.answers.shells().contains_key(&shell.spec) {
            drop(state);
            settle(Settled::Agreed);
        } else {
            let permissions = shell
                .permissions
                .iter()
                .flatten()
                .filter(|permission| !permission.is_everyday())
                .map(|permission| AskedPermission {
                    permission: permission.to_string(),
                    reason: shell.reasons.get(permission).cloned(),
                })
                .collect();
            let question = ShellQuestion {
                first_use: true,
                starting,
                ..about(shell, permissions)
            };
            state.question(asker, question, settle);
        }
    }

    /// Ask the user to let `shell`, which lists `permission`, use it. `settle`
    /// hears the answer, at once when it was given before.
    pub fn ask(
        &self,
        asker: Asker,
        shell: &ShellPackage,
        permission: Permission,
        reason: Option<String>,
        settle: Settle,
    ) {
        let mut state = self.0.lock().unwrap();
        let answer = match needs_no_answer(shell, permission) {
            true => Some(Answer::Allowed),
            false => state.answer(shell, permission),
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
                let permission = permission.to_string();
                let question = about(shell, vec![AskedPermission { permission, reason }]);
                state.question(asker, question, settle);
            }
        }
    }

    /// Take the user's `answer` to the question `id`, and show the next.
    pub fn answered(&self, id: u32, answer: ShellAnswer) -> Result<Answered, String> {
        let mut state = self.0.lock().unwrap();
        if state.questions.front().map(|first| first.question.id) != Some(id) {
            return Err(format!("no question {id} is being asked"));
        }
        let Waiting {
            question,
            settle: waiting,
        } = state.questions.pop_front().expect("checked above");
        let (settled, given) = settled(&question, &answer);
        let unsaved = given.and_then(|answers| {
            state
                .answers
                .record(&question.shell, answers)
                .err()
                .map(|why| why.to_string())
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
        for waiting in &mut state.questions {
            waiting.settle.retain(|(who, _)| *who != asker);
        }
        state.questions.retain(|waiting| !waiting.settle.is_empty());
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

    /// The question on the screen, for a page's channel that just connected.
    pub fn asking(&self) -> Option<ShellQuestion> {
        self.0.lock().unwrap().asking()
    }
}

impl State {
    fn answer(&self, shell: &ShellPackage, permission: Permission) -> Option<Answer> {
        self.answers.answer(&shell.spec, &permission.to_string())
    }

    /// Put `question` in line, or wait for the same one with who asked first.
    fn question(&mut self, asker: Asker, question: ShellQuestion, settle: Settle) {
        let same = self.questions.iter_mut().find(|waiting| {
            let asked = &waiting.question;
            asked.shell == question.shell
                && asked.first_use == question.first_use
                && names(asked).eq(names(&question))
        });
        if let Some(waiting) = same {
            waiting.settle.push((asker, settle));
            return;
        }
        self.last_id += 1;
        self.questions.push_back(Waiting {
            question: ShellQuestion {
                id: self.last_id,
                ..question
            },
            settle: vec![(asker, settle)],
        });
        if self.questions.len() == 1 {
            self.show_the_first();
        }
    }

    fn first_id(&self) -> Option<u32> {
        self.questions.front().map(|first| first.question.id)
    }

    fn asking(&self) -> Option<ShellQuestion> {
        self.questions
            .front()
            .filter(|_| !self.locked)
            .map(|first| first.question.clone())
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

/// The switch for an answer kept by name. `None` for a permission this version
/// does not know, which grants nothing here.
fn switch((name, answer): (&String, &Answer)) -> Option<PermissionSwitch> {
    let known = Permission::deserialize(StrDeserializer::<ValueError>::new(name));
    known.ok().map(|permission| PermissionSwitch {
        permission,
        allowed: *answer == Answer::Allowed,
    })
}

/// A question about a running `shell`, before it has an id.
fn about(shell: &ShellPackage, permissions: Vec<AskedPermission>) -> ShellQuestion {
    ShellQuestion {
        id: 0,
        name: shell.name.clone().unwrap_or_else(|| shell.spec.clone()),
        shell: shell.spec.clone(),
        first_use: false,
        starting: false,
        permissions,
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

    use super::*;

    /// A desk, what its screen was told to show, and the answers pages heard.
    struct Desk {
        permissions: ShellPermissions,
        shown: Receiver<Option<ShellQuestion>>,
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
            permission: Permission,
        ) -> Receiver<Settled> {
            let (settle, settled) = channel();
            self.permissions.ask(
                asker,
                shell,
                permission,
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

        /// The question shown last, if the screen is up.
        fn on_the_screen(&self) -> Option<ShellQuestion> {
            self.shown.try_iter().last().expect("the screen changed")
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
            reasons: [(Permission::Screen, "For the Record button".into())].into(),
        }
    }

    fn agreed(permission: &str) -> ShellAnswer {
        ShellAnswer::Agreed {
            allowed: vec![permission.into()],
        }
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
                first_use: false,
                starting: false,
                permissions: vec![AskedPermission {
                    permission: "screen".into(),
                    reason: Some("For the Record button".into()),
                }],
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

    fn change(shell: &str, permission: Permission, allowed: bool) -> ShellPermissionChange {
        ShellPermissionChange {
            shell: shell.into(),
            permission,
            allowed,
        }
    }

    fn switched(permission: Permission, allowed: bool) -> PermissionSwitch {
        PermissionSwitch {
            permission,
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
        let set = desk
            .permissions
            .set(&change(&shell.spec, Permission::Screen, false));
        assert!(set.is_err_and(|why| why.starts_with("it holds until you restart")));
        assert!(!desk.permissions.allows(&shell, Permission::Screen));
        assert!(desk.permissions.known(&[shell])[0]
            .permissions
            .contains(&switched(Permission::Screen, false)));
    }

    #[test]
    fn settings_cannot_answer_for_a_shell_the_user_never_agreed_to() {
        let desk = desk();
        let set = desk
            .permissions
            .set(&change("github:harbor/shell", Permission::Screen, true));
        assert!(set.is_err());
        assert_eq!(desk.permissions.known(&[]), []);
    }
}
