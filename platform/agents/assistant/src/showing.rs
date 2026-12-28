//! The desktop the user is trying, and what they ask for on the card over it.
//!
//! `domicile take-changes` says what they ask and takes what the card says of
//! it (`docs/architecture/TRYING-A-SHELL.md`). It ends with the trial.

use std::io::{BufRead, BufReader, Write};
use std::process::{ChildStdin, Stdio};
use std::sync::atomic::AtomicBool;
use std::sync::mpsc::{Receiver, Sender};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;

use domicile_control::{TrialAsk, TrialChanges};

use crate::desk::Works;
use crate::desktops::{Desktops, Version};
use crate::keyring::Keyring;
use crate::talk::Talk;
use crate::tryout::{Domicile, Tries};
use crate::Failure;

/// What came from the card `card`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FromCard {
    pub card: u64,
    /// What the user asked, or `None` once they kept the desktop or went back.
    pub asked: Option<TrialAsk>,
}

/// How a change ended.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Ended {
    /// The model had nothing left to do, and said this last.
    Done(Option<String>),
    /// The user gave it up.
    Stopped,
    Failed(Failure),
}

pub struct Showing {
    domicile: Domicile,
    desktops: Desktops,
    asks: Sender<FromCard>,
    now: Mutex<Now>,
}

#[derive(Default)]
struct Now {
    /// Counts the cards, to tell one from the next.
    cards: u64,
    shown: Option<Shown>,
}

struct Shown {
    card: u64,
    desktop: String,
    /// What the user saw of it, oldest first. Undo goes back through them.
    versions: Vec<Version>,
    changing: Option<Changing>,
    /// Takes what the card says.
    says: ChildStdin,
    /// Whether the user kept it or went back.
    over: bool,
}

/// A change under way.
struct Changing {
    /// The files before it.
    before: Version,
    /// How many versions there were.
    had: usize,
}

impl Shown {
    fn says(&mut self, changing: bool, note: Option<String>) {
        let says = TrialChanges {
            made: u32::try_from(self.versions.len() - 1).expect("nobody asks for so many"),
            changing,
            note,
        };
        let line = serde_json::to_string(&says).expect("it is plain data");
        // One that ended says so on its stdout.
        let _ = writeln!(self.says, "{line}");
    }
}

impl Showing {
    /// One that sends `asks` what comes from the cards, for [`serve`].
    pub fn new(domicile: Domicile, desktops: Desktops, asks: Sender<FromCard>) -> Arc<Showing> {
        Arc::new(Showing {
            domicile,
            desktops,
            asks,
            now: Mutex::default(),
        })
    }

    /// The user sees `desktop` now, as its files are.
    pub fn shown(self: &Arc<Self>, desktop: &str) -> Result<(), String> {
        let version = self
            .desktops
            .version(desktop)
            .map_err(|why| why.to_string())?;
        let mut now = self.now();
        if let Some(shown) = now
            .shown
            .as_mut()
            .filter(|shown| !shown.over && shown.desktop == desktop)
        {
            match &shown.changing {
                // However often one change shows it, Undo takes it back whole.
                Some(changing) => {
                    shown.versions.truncate(changing.had);
                    shown.versions.push(version);
                }
                None => {
                    shown.versions.push(version);
                    shown.says(false, None);
                }
            }
            return Ok(());
        }
        now.cards += 1;
        let card = now.cards;
        let says = self.listens(card).map_err(|why| why.to_string())?;
        now.shown = Some(Shown {
            card,
            desktop: desktop.to_string(),
            versions: vec![version],
            changing: None,
            says,
            over: false,
        });
        Ok(())
    }

    /// Starts passing on what the user asks on `card`.
    fn listens(self: &Arc<Self>, card: u64) -> std::io::Result<ChildStdin> {
        let mut child = (self.domicile)()
            .arg("take-changes")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()?;
        let says = child.stdin.take().expect("its stdin is piped");
        let asked = BufReader::new(child.stdout.take().expect("its stdout is piped"));
        let showing = Arc::clone(self);
        thread::spawn(move || {
            for line in asked.lines() {
                // One from another version of Domicile is no use. Without it,
                // the card has Keep and Back alone.
                let Some(asked) = line.ok().and_then(|line| serde_json::from_str(&line).ok())
                else {
                    break;
                };
                showing.sends(card, Some(asked));
            }
            if let Some(shown) = showing.now().of(card) {
                shown.over = true;
            }
            showing.sends(card, None);
            let _ = child.kill();
            let _ = child.wait();
        });
        Ok(says)
    }

    fn sends(&self, card: u64, asked: Option<TrialAsk>) {
        // Nobody serves the cards while the service ends.
        let _ = self.asks.send(FromCard { card, asked });
    }

    /// Starts a change to the desktop under `card`, answering its name, unless
    /// the trial is over.
    pub fn starts(&self, card: u64) -> Option<String> {
        let mut now = self.now();
        let shown = now.of(card).filter(|shown| !shown.over)?;
        match self.desktops.version(&shown.desktop) {
            Ok(before) => {
                shown.changing = Some(Changing {
                    before,
                    had: shown.versions.len(),
                });
                Some(shown.desktop.clone())
            }
            Err(why) => {
                shown.says(false, Some(why.to_string()));
                None
            }
        }
    }

    /// Ends the change under `card`: its files are again what the user sees,
    /// and the card says how it went. Answers whether that took any back.
    pub fn settles(&self, card: u64, ended: Ended) -> bool {
        let mut now = self.now();
        let Some(shown) = now.of(card) else {
            return false;
        };
        let Some(Changing { before, had }) = shown.changing.take() else {
            return false;
        };
        let made = shown.versions.len() > had;
        let seen = match shown.versions.last() {
            Some(last) if made => last,
            Some(_) | None => &before,
        };
        let differs = self.desktops.version(&shown.desktop).as_ref() != Ok(seen);
        let put_back = match differs {
            true => self.desktops.put_back(&shown.desktop, seen),
            false => Ok(()),
        };
        let note = match (put_back, ended) {
            (Err(why), _) => Some(why.to_string()),
            (Ok(()), _) if made => None,
            (Ok(()), Ended::Stopped) => None,
            (Ok(()), Ended::Failed(why)) => Some(on_the_card(&why).to_string()),
            (Ok(()), Ended::Done(_)) if differs => {
                Some("That change didn't work, so I took it back.".to_string())
            }
            (Ok(()), Ended::Done(said)) => {
                Some(said.unwrap_or_else(|| "Nothing changed.".to_string()))
            }
        };
        shown.says(false, note);
        differs
    }

    /// Says on `card` that nothing is being done.
    pub fn rests(&self, card: u64) {
        if let Some(shown) = self.now().of(card) {
            shown.says(false, None);
        }
    }

    /// Takes back the last change to the desktop under `card`, and shows it so.
    /// Answers its name when it did.
    pub fn undoes(&self, card: u64, tries: &impl Tries) -> Option<String> {
        let (desktop, last, before) = {
            let mut now = self.now();
            let shown = now.of(card).filter(|shown| !shown.over)?;
            let [.., before, last] = shown.versions.as_slice() else {
                shown.says(false, None);
                return None;
            };
            (shown.desktop.clone(), last.clone(), before.clone())
        };
        let shows = |version| {
            self.desktops
                .put_back(&desktop, version)
                .map_err(|why| why.to_string())
        };
        let undone = shows(&before)
            .and_then(|()| {
                self.desktops
                    .project(&desktop)
                    .map_err(|why| why.to_string())
            })
            .and_then(|project| tries.show(&project));
        let kept = match undone {
            Ok(()) => Ok(()),
            // What the user still sees.
            Err(why) => shows(&last).and(Err(why)),
        };
        let mut now = self.now();
        let shown = now.of(card)?;
        match kept {
            Ok(()) => {
                shown.versions.pop();
                shown.says(false, None);
                Some(desktop)
            }
            Err(why) => {
                shown.says(false, Some(why));
                None
            }
        }
    }

    fn now(&self) -> MutexGuard<'_, Now> {
        self.now.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl Now {
    /// The desktop under `card`, if it is still the last one shown.
    fn of(&mut self, card: u64) -> Option<&mut Shown> {
        self.shown.as_mut().filter(|shown| shown.card == card)
    }
}

/// What the card says of a change that `why` ended.
fn on_the_card(why: &Failure) -> &'static str {
    match why {
        Failure::SignedOut => "Sign in to the assistant again to change it.",
        Failure::Key(_) => "Check the assistant's API key in Settings, then try again.",
        Failure::LimitReached => "Your ChatGPT plan's limit is reached. Try again later.",
        Failure::Unreachable(_) => "The assistant can't be reached. Check your connection.",
        Failure::Refused(_)
        | Failure::TooLong(_)
        | Failure::Desk(_)
        | Failure::Keyring(_)
        | Failure::Sound(_) => "Something went wrong, so nothing changed.",
    }
}

/// Does what the user asks on the cards, until none can come any more.
pub fn serve<K: Keyring + 'static, W: Works + 'static, T: Tries + 'static>(
    asks: Receiver<FromCard>,
    talk: &Arc<Talk<K, W>>,
    showing: &Arc<Showing>,
    tries: &Arc<dyn Fn() -> T + Send + Sync>,
) {
    let mut last: Option<(u64, Arc<AtomicBool>)> = None;
    for FromCard { card, asked } in asks {
        let (talk, showing) = (Arc::clone(talk), Arc::clone(showing));
        match asked {
            Some(TrialAsk::Change { text }) => {
                let stopped = Arc::new(AtomicBool::new(false));
                last = Some((card, Arc::clone(&stopped)));
                thread::spawn(move || talk.change(&showing, card, &text, &stopped));
            }
            Some(TrialAsk::Undo) => {
                let tries = Arc::clone(tries);
                thread::spawn(move || talk.undo(&showing, card, &tries()));
            }
            Some(TrialAsk::Stop) | None => {
                if let Some((_, stopped)) = last.take_if(|(of, _)| *of == card) {
                    talk.stop_change(&stopped);
                }
            }
        }
    }
}
