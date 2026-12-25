//! The conversation the shell shows: what the user asks starts a turn, or
//! joins the one under way, and [`State`] says how it goes.

mod calling;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::thread;

use crate::account::Accounts;
use crate::desk::{Step, Works};
use crate::keyring::Keyring;
use crate::model::Models;
use crate::phone::PickUp;
use crate::provider::Provider;
use crate::showing::{Ended, Showing};
use crate::signin::SignIn;
use crate::state::{Ask, Entry, Phase, State, Status, Who};
use crate::tryout::Tries;
use crate::turn::{self, Answer, Conversation, Person, Request};
use crate::Failure;

/// Ends the tools a turn works with, from any thread.
pub type End = Box<dyn Fn() + Send>;

/// What a turn is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Purpose<'a> {
    /// What the user asked, let into the desk with the request's `pass`.
    Asked { pass: Option<&'a str> },
    /// A change to the desktop they are trying, and nothing else.
    Change { desktop: &'a str },
}

/// Starts the tools a turn works with.
pub type Start<W> = Box<dyn Fn(Purpose<'_>) -> Result<(End, W), Failure> + Send + Sync>;

/// The assistant, as the shell drives it.
pub struct Talk<K, W> {
    accounts: Arc<Accounts<K>>,
    start: Start<W>,
    pick_up: PickUp,
    board: Board,
    /// What was said and done, for the one turn that runs.
    conversation: Mutex<Conversation>,
}

/// How it goes, and who hears when that changes.
struct Board {
    /// Called after each change to the state.
    changed: Box<dyn Fn() + Send + Sync>,
    now: Mutex<Now>,
    /// Wakes whoever waits for `now` to change.
    moved: Condvar,
}

impl Board {
    fn now(&self) -> MutexGuard<'_, Now> {
        self.now.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn alter(&self, change: impl FnOnce(&mut Now)) {
        change(&mut self.now());
        self.tells();
    }

    /// Tells everyone that the state is another.
    fn tells(&self) {
        self.moved.notify_all();
        (self.changed)();
    }

    /// Waits for the turn under way to end, or for `stopped`. It gets a no to
    /// each step it asks about: the user moved on.
    fn at_rest(&self, stopped: &AtomicBool) -> MutexGuard<'_, Now> {
        let mut now = self.now.lock().unwrap_or_else(PoisonError::into_inner);
        while !stopped.load(Ordering::Relaxed) {
            let Some(turn) = &mut now.turn else {
                break;
            };
            if let Some(reply) = turn.reply.take() {
                let _ = reply.send(Answer::No);
            }
            now = self.moved.wait(now).unwrap_or_else(PoisonError::into_inner);
        }
        now
    }
}

#[derive(Default)]
struct Now {
    state: State,
    turn: Option<Turn>,
    call: Option<calling::Call>,
    /// Cancels the sign-in under way.
    signing_in: Option<Arc<AtomicBool>>,
    /// Counts the steps asked about.
    asked: u64,
    /// The model the shell last asked for.
    model: Option<String>,
}

impl Now {
    /// Starts a turn for `text`, which `stopped` ends.
    fn begins(&mut self, text: &str, stopped: &Arc<AtomicBool>) {
        self.state.entries.push(Entry::You { text: text.into() });
        self.state.failure = None;
        self.state.phase = Phase::Working;
        self.turn = Some(Turn {
            stopped: Arc::clone(stopped),
            end: None,
            more: Vec::new(),
            reply: None,
        });
    }
}

/// A turn under way.
struct Turn {
    stopped: Arc<AtomicBool>,
    end: Option<End>,
    /// What the user asked since it started.
    more: Vec<Request>,
    /// Answers the step it waits on.
    reply: Option<Sender<Answer>>,
}

impl<K: Keyring + 'static, W: Works + 'static> Talk<K, W> {
    /// One that reads who is signed in, which can take the user unlocking
    /// their keyring.
    pub fn new(
        accounts: Accounts<K>,
        start: Start<W>,
        pick_up: PickUp,
        changed: Box<dyn Fn() + Send + Sync>,
    ) -> Arc<Talk<K, W>> {
        let talk = Arc::new(Talk {
            accounts: Arc::new(accounts),
            start,
            pick_up,
            board: Board {
                changed,
                now: Mutex::default(),
                moved: Condvar::new(),
            },
            conversation: Mutex::default(),
        });
        let reading = Arc::clone(&talk);
        thread::spawn(move || reading.settle_account(None));
        talk
    }

    /// What the shell shows.
    pub fn state(&self) -> State {
        self.board.now().state.clone()
    }

    /// Starts signing in, answering the page to open.
    pub fn sign_in(self: &Arc<Self>) -> Result<String, Failure> {
        let sign_in = SignIn::start(self.accounts.endpoints(), &self.accounts.install()?)?;
        let url = sign_in.url.clone();
        let canceled = Arc::new(AtomicBool::new(false));
        self.board.alter(|now| {
            if let Some(last) = now.signing_in.replace(Arc::clone(&canceled)) {
                last.store(true, Ordering::Relaxed);
            }
            now.state.account = Who::SigningIn;
            now.state.failure = None;
        });
        let talk = Arc::clone(self);
        thread::spawn(move || {
            let (http, endpoints) = (talk.accounts.http(), talk.accounts.endpoints());
            let failure = match sign_in.finish(http, endpoints, &canceled) {
                Ok(Some(account)) => talk.accounts.signed_in(account).err(),
                Ok(None) => None,
                Err(why) => Some(why),
            };
            // One canceled for a newer sign-in says nothing.
            if !canceled.load(Ordering::Relaxed) {
                talk.board.alter(|now| now.signing_in = None);
                talk.settle_account(failure);
            }
        });
        Ok(url)
    }

    /// Gives up the sign-in under way.
    pub fn cancel_sign_in(&self) {
        let under_way = self.board.now().signing_in.take();
        if let Some(canceled) = under_way {
            canceled.store(true, Ordering::Relaxed);
            self.settle_account(None);
        }
    }

    /// Signs out, and forgets the conversation. OpenAI hears of it after.
    pub fn sign_out(self: &Arc<Self>) {
        self.clear();
        match self.accounts.sign_out() {
            Ok(None) => self.settle_account(None),
            Ok(Some(account)) => {
                self.settle_account(None);
                let talk = Arc::clone(self);
                thread::spawn(move || {
                    if let Err(why) = talk.accounts.revoke(&account) {
                        talk.settle_account(Some(why));
                    }
                });
            }
            Err(why) => self.settle_account(Some(why)),
        }
    }

    /// Keeps the user's `key` for `provider`, or forgets it.
    pub fn set_key(&self, provider: Provider, key: Option<&str>) -> Result<(), Failure> {
        let kept = self.accounts.set_key(provider, key);
        self.settle_account(kept.as_ref().err().cloned());
        if provider == Provider::Openai {
            // A call under way is on the key it had.
            self.hang_up();
        }
        kept
    }

    /// Does what the user asks, or tells the turn under way.
    pub fn ask(self: &Arc<Self>, request: Request) {
        let mut stopped = None;
        self.board.alter(|now| {
            now.model.clone_from(&request.model);
            match &mut now.turn {
                Some(turn) => {
                    now.state.entries.push(Entry::You {
                        text: request.text.clone(),
                    });
                    now.state.failure = None;
                    turn.more.push(request.clone());
                    // A new word instead of a yes changes course.
                    if let Some(reply) = turn.reply.take() {
                        let _ = reply.send(Answer::No);
                    }
                }
                None => {
                    let flag = Arc::new(AtomicBool::new(false));
                    stopped = Some(Arc::clone(&flag));
                    now.begins(&request.text, &flag);
                }
            }
        });
        if let Some(stopped) = stopped {
            let talk = Arc::clone(self);
            thread::spawn(move || talk.turned(request, &stopped));
        }
    }

    /// Answers the step asked about as `id`; nothing when it waits no longer.
    pub fn answer(&self, id: &str, answer: Answer) {
        let mut now = self.board.now();
        if now.state.ask.as_ref().is_some_and(|ask| ask.id == id) {
            if let Some(reply) = now.turn.as_mut().and_then(|turn| turn.reply.take()) {
                // The turn may have just been stopped.
                let _ = reply.send(answer);
            }
        }
    }

    /// Stops the turn under way, and what it is doing on the desk.
    pub fn stop(&self) {
        let mut end = None;
        self.board.alter(|now| {
            if let Some(turn) = now.turn.take() {
                turn.stopped.store(true, Ordering::Relaxed);
                end = turn.end;
                // Dropping its `reply` is a no.
            }
            now.state.phase = Phase::Idle;
            now.state.ask = None;
            ended(&mut now.state, false);
        });
        // It can take seconds, which nobody waits for to see the state.
        if let Some(end) = end {
            end();
        }
    }

    /// Stops, and forgets the conversation.
    pub fn clear(&self) {
        self.stop();
        self.board.alter(|now| {
            now.state.entries.clear();
            now.state.failure = None;
        });
        *self.conversation() = Conversation::default();
    }

    /// Makes the change `text` to the desktop under `card`, after the turn
    /// under way, until `stopped`.
    pub fn change(
        self: &Arc<Self>,
        showing: &Showing,
        card: u64,
        text: &str,
        stopped: &Arc<AtomicBool>,
    ) {
        let mut now = self.board.at_rest(stopped);
        if stopped.load(Ordering::Relaxed) {
            drop(now);
            showing.rests(card);
            return;
        }
        now.begins(text, stopped);
        let request = Request {
            text: text.into(),
            model: now.model.clone(),
            ..Request::default()
        };
        drop(now);
        self.board.tells();

        let next = {
            // Held until the files are settled, so no other turn sees them
            // half changed.
            let mut conversation = self.conversation();
            let failure = showing.starts(card).and_then(|desktop| {
                conversation.told(&format!(
                    "The user is trying {desktop} and asks for this on the small card over it. \
                     Change it, try it and show it, with no other tools and no questions. If you \
                     change nothing, the card shows what you say: one short sentence."
                ));
                let purpose = Purpose::Change { desktop: &desktop };
                let failure = self
                    .worked(&mut conversation, &request, purpose, stopped)
                    .err();
                let ended = match &failure {
                    _ if stopped.load(Ordering::Relaxed) => Ended::Stopped,
                    Some(why) => Ended::Failed(why.clone()),
                    None => Ended::Done(self.last_words()),
                };
                if showing.settles(card, ended) {
                    conversation.told(&format!(
                        "{desktop}'s files are back to what the user sees: the rest of that \
                         change is gone."
                    ));
                }
                failure
            });
            self.finished(stopped, failure)
        };
        if let Some(next) = next {
            self.turned(next, stopped);
        }
    }

    /// Takes back the last change to the desktop under `card`, after the turn
    /// under way.
    pub fn undo(&self, showing: &Showing, card: u64, tries: &impl Tries) {
        drop(self.board.at_rest(&AtomicBool::new(false)));
        let mut conversation = self.conversation();
        if let Some(desktop) = showing.undoes(card, tries) {
            conversation.told(&format!(
                "The user took back the last change to {desktop}. Its files are as they were \
                 before it."
            ));
        }
    }

    /// Stops the change that `stopped` ends, under way or still waiting.
    pub fn stop_change(&self, stopped: &Arc<AtomicBool>) {
        stopped.store(true, Ordering::Relaxed);
        let runs = self
            .board
            .now()
            .turn
            .as_ref()
            .is_some_and(|turn| Arc::ptr_eq(&turn.stopped, stopped));
        match runs {
            true => self.stop(),
            false => self.board.tells(),
        }
    }

    /// What the assistant said, if that was the last thing it did.
    fn last_words(&self) -> Option<String> {
        match self.board.now().state.entries.last() {
            Some(Entry::Said { text }) => Some(text.clone()),
            Some(Entry::You { .. } | Entry::Did { .. }) | None => None,
        }
    }

    /// Runs `request`, and then what the user asked too late for its turn.
    fn turned(self: &Arc<Self>, request: Request, stopped: &Arc<AtomicBool>) {
        let mut next = Some(request);
        while let Some(request) = next {
            let purpose = Purpose::Asked {
                pass: request.pass.as_deref(),
            };
            let failure = self
                .worked(&mut self.conversation(), &request, purpose, stopped)
                .err();
            next = self.finished(stopped, failure);
        }
    }

    /// Ends the turn that `stopped` stops, or answers what the user asked too
    /// late for it.
    fn finished(&self, stopped: &AtomicBool, failure: Option<Failure>) -> Option<Request> {
        let mut next = None;
        self.board.alter(|now| {
            if stopped.load(Ordering::Relaxed) {
                return;
            }
            let Some(turn) = &mut now.turn else {
                return;
            };
            turn.end = None;
            if let (None, false) = (&failure, turn.more.is_empty()) {
                next = Some(turn.more.remove(0));
            } else {
                now.turn = None;
                now.state.phase = Phase::Idle;
                ended(&mut now.state, false);
                now.state.failure = failure.as_ref().map(Into::into);
                if failure == Some(Failure::SignedOut) {
                    now.state.account = Who::SignedOut;
                }
            }
        });
        next
    }

    fn worked(
        self: &Arc<Self>,
        conversation: &mut Conversation,
        request: &Request,
        purpose: Purpose<'_>,
        stopped: &Arc<AtomicBool>,
    ) -> Result<(), Failure> {
        let (end, mut works) = (self.start)(purpose)?;
        let mut late = Some(end);
        self.board.alter(|now| match &mut now.turn {
            Some(turn) if Arc::ptr_eq(&turn.stopped, stopped) => turn.end = late.take(),
            _ => {}
        });
        // Stopped while the tools were starting, so nobody else ends them.
        if let Some(end) = late {
            end();
            return Ok(());
        }
        turn::run(
            conversation,
            request,
            &Models {
                accounts: Arc::clone(&self.accounts),
                stopped: Arc::clone(stopped),
            },
            &mut works,
            &Shell {
                talk: self,
                stopped,
            },
        )
    }

    /// Shows who is signed in, and `failure`.
    fn settle_account(&self, failure: Option<Failure>) {
        let who = self.accounts.who();
        // A keyring that can't be read asks the user to unlock it each time.
        let keys = match &who {
            Ok(_) => self.accounts.keys().unwrap_or_default(),
            Err(_) => Vec::new(),
        };
        self.board.alter(|now| {
            now.state.keys = keys;
            // A sign-in that started meanwhile says it later.
            if now.signing_in.is_some() {
                return;
            }
            now.state.account = match &who {
                Ok(Some(email)) => Who::SignedIn {
                    email: email.clone(),
                },
                Ok(None) | Err(_) => Who::SignedOut,
            };
            now.state.failure = failure.as_ref().or(who.as_ref().err()).map(Into::into);
        });
    }

    fn conversation(&self) -> MutexGuard<'_, Conversation> {
        self.conversation
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }
}

/// Marks what was still running as over.
fn ended(state: &mut State, worked: bool) {
    for entry in &mut state.entries {
        if let Entry::Did { status, .. } = entry {
            if *status == Status::Running {
                *status = match worked {
                    true => Status::Done,
                    false => Status::Failed,
                };
            }
        }
    }
}

/// The user, reached through the shell.
struct Shell<'a, K, W> {
    talk: &'a Talk<K, W>,
    stopped: &'a AtomicBool,
}

impl<K: Keyring + 'static, W: Works + 'static> Shell<'_, K, W> {
    /// Changes what is shown, unless the user stopped this turn: what they
    /// see then is the next one's.
    fn change(&self, change: impl FnOnce(&mut Now)) {
        self.talk.board.alter(|now| {
            if !self.stopped() {
                change(now);
            }
        });
    }
}

impl<K: Keyring + 'static, W: Works + 'static> Person for Shell<'_, K, W> {
    fn hears(&self, words: &str) {
        self.change(|now| match now.state.entries.last_mut() {
            Some(Entry::Said { text }) => text.push_str(words),
            _ => now.state.entries.push(Entry::Said {
                text: words.to_string(),
            }),
        });
    }

    fn sees(&self, what: &str) {
        self.change(|now| {
            now.state.entries.push(Entry::Did {
                text: what.to_string(),
                status: Status::Running,
            });
        });
    }

    fn sees_end(&self, worked: bool) {
        self.change(|now| ended(&mut now.state, worked));
    }

    fn answers(&self, step: &Step, wrote: &[String]) -> Answer {
        let (reply, answer) = mpsc::channel();
        self.change(|now| {
            now.asked += 1;
            now.state.phase = Phase::Asking;
            now.state.ask = Some(Ask {
                id: now.asked.to_string(),
                what: step.what.clone(),
                wrote: wrote.to_vec(),
                again: step.again.clone(),
            });
            if let Some(turn) = &mut now.turn {
                turn.reply = Some(reply);
            }
        });
        let answer = answer.recv().unwrap_or(Answer::No);
        self.change(|now| {
            now.state.phase = Phase::Working;
            now.state.ask = None;
        });
        answer
    }

    fn interjects(&self) -> Vec<Request> {
        let mut now = self.talk.board.now();
        match &mut now.turn {
            Some(turn) if !self.stopped() => std::mem::take(&mut turn.more),
            _ => Vec::new(),
        }
    }

    fn stopped(&self) -> bool {
        self.stopped.load(Ordering::Relaxed)
    }
}
