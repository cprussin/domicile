//! What the user lets each shell do beyond the everyday, and the questions
//! that ask them.
//!
//! A shell may use a permission its package lists. One that is not
//! [everyday](Permission::is_everyday) also needs the user's yes, which
//! Domicile asks for on its own screen (`docs/architecture/OWN-SCREEN.md`). A
//! running shell can ask for each once; after that the answer is a switch in
//! Settings.

use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use domicile_protocol::{AskedPermission, Permission, ShellAnswer, ShellPackage, ShellQuestion};

use crate::shell_answers::{Answer, Answers, ShellAnswers};

/// The page that asks, so its questions go when it does.
pub type Asker = usize;

/// Told whether the user allowed what was asked.
pub type Settle = Box<dyn FnOnce(bool) + Send>;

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
    allowed: bool,
    waiting: Vec<(Asker, Settle)>,
}

impl Answered {
    /// Tell the pages that asked. Once the browser knows, so a page that hears
    /// yes can use it.
    pub fn settle(self) {
        for (_, settle) in self.waiting {
            settle(self.allowed);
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
                settle(answer == Answer::Allowed);
            }
            None => state.question(asker, shell, permission, reason, settle),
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
        let answers = answers(&question, &answer);
        let allowed = answers.values().any(|answer| *answer == Answer::Allowed);
        // Nothing to keep: the user may still be asked.
        let unsaved = if answer == ShellAnswer::Unanswered {
            None
        } else {
            state
                .answers
                .record(&question.shell, answers)
                .err()
                .map(|why| why.to_string())
        };
        state.show_the_first();
        Ok(Answered {
            shell: question.shell,
            unsaved,
            allowed,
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

    fn question(
        &mut self,
        asker: Asker,
        shell: &ShellPackage,
        permission: Permission,
        reason: Option<String>,
        settle: Settle,
    ) {
        let asked = AskedPermission {
            permission: permission.to_string(),
            reason,
        };
        let same = self.questions.iter_mut().find(|waiting| {
            waiting.question.shell == shell.spec
                && waiting.question.permissions[0].permission == asked.permission
        });
        if let Some(waiting) = same {
            waiting.settle.push((asker, settle));
            return;
        }
        self.last_id += 1;
        self.questions.push_back(Waiting {
            question: ShellQuestion {
                id: self.last_id,
                name: shell.name.clone().unwrap_or_else(|| shell.spec.clone()),
                shell: shell.spec.clone(),
                first_use: false,
                permissions: vec![asked],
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

/// The answer to each permission `question` asked for.
fn answers(question: &ShellQuestion, answer: &ShellAnswer) -> Answers {
    let allowed: &[String] = match answer {
        ShellAnswer::Agreed { allowed } => allowed,
        ShellAnswer::Declined | ShellAnswer::Unanswered => &[],
    };
    question
        .permissions
        .iter()
        .map(|asked| {
            let answer = match allowed.contains(&asked.permission) {
                true => Answer::Allowed,
                false => Answer::Refused,
            };
            (asked.permission.clone(), answer)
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
        ) -> Receiver<bool> {
            let (settle, settled) = channel();
            self.permissions.ask(
                asker,
                shell,
                permission,
                Some("For the Record button".into()),
                Box::new(move |allowed| {
                    // A test may not care.
                    let _ = settle.send(allowed);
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
                permissions: vec![AskedPermission {
                    permission: "screen".into(),
                    reason: Some("For the Record button".into()),
                }],
            }
        );
        assert!(settled.try_recv().is_err(), "nobody answered yet");

        desk.answer(question.id, agreed("screen"));
        assert_eq!(settled.try_recv(), Ok(true));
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
        assert_eq!(settled.try_recv(), Ok(false));
        assert_eq!(desk.on_the_screen(), None);

        assert_eq!(
            desk.ask(1, &harbor(), Permission::Screen).try_recv(),
            Ok(false)
        );
        assert!(desk.unchanged(), "the user was asked again");
    }

    #[test]
    fn a_question_that_went_unanswered_may_be_asked_again() {
        let desk = desk();
        let settled = desk.ask(1, &harbor(), Permission::Screen);
        let id = desk.on_the_screen().expect("a question").id;
        desk.answer(id, ShellAnswer::Unanswered);
        assert_eq!(settled.try_recv(), Ok(false));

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
        assert_eq!((one.try_recv(), two.try_recv()), (Ok(true), Ok(true)));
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
}
