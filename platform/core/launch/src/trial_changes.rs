//! `domicile take-changes`: what the user asks to change in the shell they are
//! trying, for the program that wrote it, such as the desk's assistant.
//!
//! The card over the shell takes changes while such a program holds a
//! [`domicile_control::Request::TakeChanges`]. See
//! `docs/architecture/TRYING-A-SHELL.md`.

use std::io::{BufRead as _, Write as _};
use std::net::Shutdown;
use std::os::unix::net::UnixStream;
use std::sync::{Mutex, MutexGuard};

use domicile_control::{to_line, Response, TrialAsk, TrialChanges};

use crate::control::Changer;

/// Whoever takes changes to the tried shell, if anyone does.
#[derive(Default)]
pub struct Changes {
    now: Mutex<Now>,
}

#[derive(Default)]
struct Now {
    /// Counts them, to tell one that hangs up from the next.
    takers: u64,
    taker: Option<Taker>,
}

struct Taker {
    client: UnixStream,
    says: TrialChanges,
}

impl Changes {
    /// Lets `changer` take changes until it hangs up or [`Changes::end`], in
    /// place of any before it. `on` is whether a shell is being tried, and
    /// `changed` runs whenever [`Changes::says`] is another.
    pub fn take(&self, changer: Changer, on: &dyn Fn() -> bool, changed: &dyn Fn()) {
        let Changer { lines, mut client } = changer;
        let Ok(taker) = client.try_clone() else {
            return;
        };
        let id = {
            let mut now = self.now();
            // Read under the lock, so a trial that ends after this ends it.
            if !on() {
                drop(now);
                // The client may be gone already; there is no one else to tell.
                let _ = client.write_all(refused("no shell is being tried").as_bytes());
                return;
            }
            now.hang_up();
            now.takers += 1;
            now.taker = Some(Taker {
                client: taker,
                says: TrialChanges::default(),
            });
            now.takers
        };
        changed();
        for line in lines.lines() {
            let Ok(line) = line else { break };
            match serde_json::from_str(line.trim()) {
                Ok(says) => {
                    if !self.is(id, |taker| taker.says = says) {
                        return;
                    }
                    changed();
                }
                Err(why) => {
                    let _ = client.write_all(refused(&format!("'{line}': {why}")).as_bytes());
                    break;
                }
            }
        }
        if self.is(id, |_| {}) {
            self.now().hang_up();
            changed();
        }
    }

    /// What the card says of the changes, or `None` while nobody takes any.
    pub fn says(&self) -> Option<TrialChanges> {
        self.now().taker.as_ref().map(|taker| taker.says.clone())
    }

    /// Tells the taker what the user asked. The card says it is being done
    /// until the taker says otherwise.
    pub fn ask(&self, what: &TrialAsk) {
        let mut now = self.now();
        let Some(taker) = &mut now.taker else {
            return;
        };
        let told = to_line(&Response::TrialAsked(what.clone()));
        match taker.client.write_all(told.as_bytes()) {
            Ok(()) => {
                taker.says.changing = true;
                taker.says.note = None;
            }
            // It hung up, or stopped reading.
            Err(_) => now.hang_up(),
        }
    }

    /// Hangs up on the taker: the trial is over.
    pub fn end(&self) {
        self.now().hang_up();
    }

    /// Runs `with` on taker `id`, if it is still the one.
    fn is(&self, id: u64, with: impl FnOnce(&mut Taker)) -> bool {
        let mut now = self.now();
        let current = now.takers == id;
        match &mut now.taker {
            Some(taker) if current => {
                with(taker);
                true
            }
            Some(_) | None => false,
        }
    }

    fn now(&self) -> MutexGuard<'_, Now> {
        self.now.lock().expect("nothing panics holding the changes")
    }
}

impl Now {
    fn hang_up(&mut self) {
        if let Some(taker) = self.taker.take() {
            // One that hung up first is what this wants.
            let _ = taker.client.shutdown(Shutdown::Both);
        }
    }
}

fn refused(why: &str) -> String {
    to_line(&Response::Refused {
        why: why.to_string(),
    })
}
