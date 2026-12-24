//! A call: the user talks with a voice model, and what they want done is a
//! turn as any other, with the same tools and the same questions.

use std::io::{Read, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, Sender, TryRecvError};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use crate::call::{Handed, Words};
use crate::desk::Works;
use crate::keyring::Keyring;
use crate::live::{Live, Note, Said};
use crate::provider::Provider;
use crate::state::{Called, Entry, Phase, State};
use crate::talk::Talk;
use crate::turn::Request;
use crate::Failure;

/// A call the shell stops renewing ends after this long: nobody could see it
/// or end it.
const LEASE: Duration = Duration::from_secs(30);

/// A call where the user says nothing and nothing is being done ends after
/// this long, as each second costs them.
const IDLE: Duration = Duration::from_secs(2 * 60);

/// How much of the conversation before the call the voice is told of.
const BEFORE: usize = 20;

/// A call under way.
pub struct Call {
    /// What each of its turns is asked with, but for what the user said.
    asks: Request,
    renewed: Instant,
    hung_up: Arc<AtomicBool>,
}

impl<K: Keyring + 'static, W: Works + 'static> Talk<K, W> {
    /// Starts a call whose turns are asked for as `asks`, or keeps the one
    /// under way going.
    pub fn call(self: &Arc<Self>, asks: Request) {
        let mut started = None;
        self.board.alter(|now| match &mut now.call {
            Some(call) => {
                call.asks = asks;
                call.renewed = Instant::now();
            }
            None => {
                let hung_up = Arc::new(AtomicBool::new(false));
                started = Some(Arc::clone(&hung_up));
                now.state.failure = None;
                now.state.call = Some(Called::Connecting);
                now.call = Some(Call {
                    asks,
                    renewed: Instant::now(),
                    hung_up,
                });
            }
        });
        if let Some(hung_up) = started {
            let talk = Arc::clone(self);
            thread::spawn(move || {
                let failure = talk.called(&hung_up).err();
                talk.board.alter(|now| {
                    // Once hung up, what is shown is no longer this call's.
                    if !hung_up.load(Ordering::Relaxed) {
                        now.call = None;
                        now.state.call = None;
                        now.state.failure = failure.as_ref().map(Into::into);
                    }
                });
            });
        }
    }

    /// Ends the call under way. A turn it started goes on.
    pub fn hang_up(&self) {
        self.board.alter(|now| {
            if let Some(call) = now.call.take() {
                call.hung_up.store(true, Ordering::Relaxed);
            }
            now.state.call = None;
        });
    }

    fn called(self: &Arc<Self>, hung_up: &AtomicBool) -> Result<(), Failure> {
        let key = self.accounts.key(Provider::Openai)?;
        let before = said_before(&self.state());
        let mut live = Live::call(&self.accounts.endpoints().live, &key, &before)?;
        while !hung_up.load(Ordering::Relaxed) {
            if live.hears()? == Some(Said::Started) {
                let done = self.talked(&mut live, hung_up);
                live.ends();
                return done;
            }
        }
        live.ends();
        Ok(())
    }

    fn talked(self: &Arc<Self>, live: &mut Live, hung_up: &AtomicBool) -> Result<(), Failure> {
        let phone = (self.pick_up)()?;
        let hears = heard(phone.hears);
        let plays = played(phone.plays);
        let _on = phone.on;
        let mut words = Words::default();
        let mut told = Told::default();
        let mut busy_at = Instant::now();
        self.show_call(hung_up, String::new());
        loop {
            let now = Instant::now();
            let state = self.state();
            let renewed = self.board.now().call.as_ref().map(|call| call.renewed);
            if hung_up.load(Ordering::Relaxed) || over(now, renewed, busy_at) {
                return Ok(());
            }
            // A step that waits may wait for hours.
            if state.phase == Phase::Working {
                busy_at = now;
            }
            match live.hears()? {
                Some(Said::Heard(more)) => {
                    words.hear(&more, now);
                    busy_at = now;
                    self.show_call(hung_up, words.heard());
                }
                Some(Said::Speaks(more)) => words.speak(&more),
                // A phone that is gone says so below.
                Some(Said::Sound(sound)) => drop(plays.send(sound)),
                Some(Said::HandsOver(id)) => words.hand_over(id, now),
                Some(Said::Started) | None => {}
            }
            told.tells(live, &state)?;
            let asking = state.phase == Phase::Asking;
            loop {
                match hears.try_recv() {
                    // While a step waits, nobody in the room can answer it.
                    Ok(_) if asking => {}
                    Ok(sound) => live.speaks(&sound)?,
                    Err(TryRecvError::Empty) => break,
                    Err(TryRecvError::Disconnected) => {
                        return Err(Failure::Sound("domicile-voice ended early".into()))
                    }
                }
            }
            // Asked while a step waits, it would be a no to that step.
            if !asking {
                match words.task(now) {
                    Some(Handed::Task { id, text, heard }) => {
                        told.about = Some(id);
                        self.show_call(hung_up, String::new());
                        let asks = self.board.now().call.as_ref().map(|call| call.asks.clone());
                        if let Some(asks) = asks {
                            self.ask(Request {
                                text,
                                heard: Some(heard),
                                ..asks
                            });
                        }
                    }
                    Some(Handed::Nothing { id }) => {
                        live.notes(Note::Aloud, Some(&id), "You didn't catch what they want.")?;
                    }
                    None => {}
                }
            }
        }
    }

    /// Shows that the call is on, and what the user is saying.
    fn show_call(&self, hung_up: &AtomicBool, heard: String) {
        self.board.alter(|now| {
            if !hung_up.load(Ordering::Relaxed) {
                now.state.call = Some(Called::On { heard });
            }
        });
    }
}

/// Whether a call is over at `now`: the shell last `renewed` it, or let it go,
/// and something was last said or done at `busy_at`.
fn over(now: Instant, renewed: Option<Instant>, busy_at: Instant) -> bool {
    renewed.is_none_or(|renewed| now.saturating_duration_since(renewed) > LEASE)
        || now.saturating_duration_since(busy_at) > IDLE
}

/// What the voice was told of the work.
#[derive(Default)]
struct Told {
    /// What it handed over last.
    about: Option<String>,
    ask: Option<String>,
    doing: Option<String>,
    working: bool,
}

impl Told {
    /// Tells `live` what changed.
    fn tells(&mut self, live: &mut Live, state: &State) -> Result<(), Failure> {
        let about = self.about.clone();
        let about = about.as_deref();
        let ask = state.ask.as_ref();
        let asks = ask.map(|ask| ask.id.clone());
        if asks != self.ask {
            if let Some(ask) = ask {
                live.notes(
                    Note::Aloud,
                    about,
                    &format!(
                        "A step waits for the user to press Allow or No on the card: {}",
                        ask.what
                    ),
                )?;
            }
            if self.ask.is_some() != asks.is_some() {
                live.listens(asks.is_none())?;
            }
            self.ask = asks;
        }
        let working = state.phase != Phase::Idle;
        let doing = doing(state);
        if working && doing.is_some() && doing != self.doing {
            live.notes(
                Note::Silent,
                about,
                &format!("Now: {}", doing.as_deref().unwrap_or_default()),
            )?;
        }
        self.doing = doing;
        if self.working && !working {
            let came = match (&state.failure, answer(state)) {
                (Some(failure), _) => format!("It did not work: {}", failure.detail),
                (None, Some(answer)) => answer,
                (None, None) => "It was stopped before it was done.".into(),
            };
            live.notes(Note::Aloud, about, &came)?;
            self.about = None;
        }
        self.working = working;
        Ok(())
    }
}

/// What is being done, once something is.
fn doing(state: &State) -> Option<String> {
    state.entries.iter().rev().find_map(|entry| match entry {
        Entry::Did { text, .. } => Some(text.clone()),
        _ => None,
    })
}

/// What was said to what the user asked last.
fn answer(state: &State) -> Option<String> {
    state
        .entries
        .iter()
        .rev()
        .take_while(|entry| !matches!(entry, Entry::You { .. }))
        .find_map(|entry| match entry {
            Entry::Said { text } => Some(text.clone()),
            _ => None,
        })
}

/// The last of the conversation, each part by the user or not.
fn said_before(state: &State) -> Vec<(bool, String)> {
    let said: Vec<(bool, String)> = state
        .entries
        .iter()
        .filter_map(|entry| match entry {
            Entry::You { text } => Some((true, text.clone())),
            Entry::Said { text } => Some((false, text.clone())),
            Entry::Did { .. } => None,
        })
        .collect();
    said[said.len().saturating_sub(BEFORE)..].to_vec()
}

/// What the microphone hears, until its end.
fn heard(mut from: impl Read + Send + 'static) -> Receiver<Vec<u8>> {
    let (hears, heard) = mpsc::channel();
    thread::spawn(move || {
        let mut read = [0; 4800];
        while let Ok(count @ 1..) = from.read(&mut read) {
            if hears.send(read[..count].to_vec()).is_err() {
                return;
            }
        }
    });
    heard
}

/// Where sound to play goes. A thread waits for the speakers, so the call
/// does not.
fn played(mut to: impl Write + Send + 'static) -> Sender<Vec<u8>> {
    let (plays, played) = mpsc::channel::<Vec<u8>>();
    thread::spawn(move || {
        for sound in played {
            if to.write_all(&sound).is_err() {
                return;
            }
        }
    });
    plays
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_call_nobody_keeps_or_uses_ends() {
        let start = Instant::now();
        let after = |seconds| start + Duration::from_secs(seconds);
        assert!(!over(after(29), Some(start), start));
        assert!(over(after(31), Some(start), after(31)));
        assert!(!over(after(119), Some(after(110)), start));
        assert!(over(after(121), Some(after(110)), start));
        assert!(over(start, None, start));
    }
}
