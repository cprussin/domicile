//! The conversation the shell shows: what the user asks starts a turn, or
//! joins the one under way, and [`State`] says how it goes.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;

use crate::account::Accounts;
use crate::desk::{Step, Works};
use crate::keyring::Keyring;
use crate::model::Plan;
use crate::signin::SignIn;
use crate::state::{Ask, Entry, Phase, State, Status, Who};
use crate::turn::{self, Answer, Conversation, Person, Request};
use crate::Failure;

/// Ends the tools a turn works with, from any thread.
pub type End = Box<dyn Fn() + Send>;

/// Starts the tools a turn works with, let into the desk with the user's
/// request's `pass`.
pub type Start<W> = Box<dyn Fn(Option<&str>) -> Result<(End, W), Failure> + Send + Sync>;

/// The assistant, as the shell drives it.
pub struct Talk<K, W> {
    accounts: Arc<Accounts<K>>,
    start: Start<W>,
    board: Board,
    /// What was said and done, for the one turn that runs.
    conversation: Mutex<Conversation>,
}

/// How it goes, and who hears when that changes.
struct Board {
    /// Called after each change to the state.
    changed: Box<dyn Fn() + Send + Sync>,
    now: Mutex<Now>,
    /// What was said and done, for the one turn that runs.
    conversation: Mutex<Conversation>,
}

#[derive(Default)]
struct Now {
    state: State,
    turn: Option<Turn>,
    /// Cancels the sign-in under way.
    signing_in: Option<Arc<AtomicBool>>,
    /// Counts the steps asked about.
    asked: u64,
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
        changed: Box<dyn Fn() + Send + Sync>,
    ) -> Arc<Talk<K, W>> {
        let talk = Arc::new(Talk {
            accounts: Arc::new(accounts),
            start,
            changed,
            now: Mutex::default(),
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
        let (_, endpoints) = self.accounts.openai();
        let sign_in = SignIn::start(endpoints, &self.accounts.install()?)?;
        let url = sign_in.url.clone();
        let canceled = Arc::new(AtomicBool::new(false));
        self.change(|now| {
            if let Some(last) = now.signing_in.replace(Arc::clone(&canceled)) {
                last.store(true, Ordering::Relaxed);
            }
            now.state.account = Who::SigningIn;
            now.state.failure = None;
        });
        let talk = Arc::clone(self);
        thread::spawn(move || {
            let (http, endpoints) = talk.accounts.openai();
            let failure = match sign_in.finish(http, endpoints, &canceled) {
                Ok(Some(account)) => talk.accounts.signed_in(account).err(),
                Ok(None) => None,
                Err(why) => Some(why),
            };
            // One canceled for a newer sign-in says nothing.
            if !canceled.load(Ordering::Relaxed) {
                talk.change(|now| now.signing_in = None);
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

    /// Does what the user asks, or tells the turn under way.
    pub fn ask(self: &Arc<Self>, request: Request) {
        let mut stopped = None;
        self.change(|now| {
            now.state.entries.push(Entry::You {
                text: request.text.clone(),
            });
            now.state.failure = None;
            match &mut now.turn {
                Some(turn) => {
                    turn.more.push(request.clone());
                    // A new word instead of a yes changes course.
                    if let Some(reply) = turn.reply.take() {
                        let _ = reply.send(Answer::No);
                    }
                }
                None => {
                    let flag = Arc::new(AtomicBool::new(false));
                    stopped = Some(Arc::clone(&flag));
                    now.state.phase = Phase::Working;
                    now.turn = Some(Turn {
                        stopped: flag,
                        end: None,
                        more: Vec::new(),
                        reply: None,
                    });
                }
            }
        });
        if let Some(stopped) = stopped {
            let talk = Arc::clone(self);
            thread::spawn(move || talk.turned(request, stopped));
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
        self.change(|now| {
            if let Some(turn) = now.turn.take() {
                turn.stopped.store(true, Ordering::Relaxed);
                if let Some(end) = turn.end {
                    end();
                }
                // Dropping its `reply` is a no.
            }
            now.state.phase = Phase::Idle;
            now.state.ask = None;
            ended(&mut now.state, false);
        });
    }

    /// Stops, and forgets the conversation.
    pub fn clear(&self) {
        self.stop();
        self.change(|now| {
            now.state.entries.clear();
            now.state.failure = None;
        });
        *self.conversation() = Conversation::default();
    }

    /// Runs `request`, and then what the user asked too late for its turn.
    fn turned(self: &Arc<Self>, request: Request, stopped: Arc<AtomicBool>) {
        let mut next = Some(request);
        while let Some(request) = next {
            let failure = self.worked(&request, &stopped).err();
            next = None;
            self.change(|now| {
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
        }
    }

    fn worked(
        self: &Arc<Self>,
        request: &Request,
        stopped: &Arc<AtomicBool>,
    ) -> Result<(), Failure> {
        let mut conversation = self.conversation();
        let (end, mut works) = (self.start)(request.pass.as_deref())?;
        let mut late = Some(end);
        self.change(|now| match &mut now.turn {
            Some(turn) if Arc::ptr_eq(&turn.stopped, stopped) => turn.end = late.take(),
            _ => {}
        });
        // Stopped while the tools were starting, so nobody else ends them.
        if let Some(end) = late {
            end();
            return Ok(());
        }
        turn::run(
            &mut conversation,
            request,
            &Plan {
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
        self.change(|now| {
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

    fn change(&self, change: impl FnOnce(&mut Now)) {
        change(&mut self.now());
        (self.changed)();
    }

    fn now(&self) -> MutexGuard<'_, Now> {
        self.now.lock().unwrap_or_else(PoisonError::into_inner)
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
        self.talk.change(|now| {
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
