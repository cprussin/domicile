//! Switches apps' accessibility trees on while an agent is in, on a thread of
//! its own: a stop comes on the compositor's Wayland thread, which must not
//! wait on another process.
//!
//! AT-SPI keeps the setting across logins, so a file marks that the desk
//! turned it on. A compositor that dies with an agent in leaves it, and the
//! next turns the trees off. The file is locked while its compositor lives, so
//! a desktop nested in another leaves the other's alone.

use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Sender};
use std::thread;

use crate::Accessibility;

/// Switches one [`Accessibility`], in the order asked.
pub struct Switch(Sender<Asked>);

enum Asked {
    On { done: Sender<()> },
    Off,
}

impl Switch {
    /// Keeps its mark at `mark`; without one, a compositor that dies leaves
    /// the trees on.
    pub fn new(accessibility: Accessibility, mark: Option<PathBuf>) -> Switch {
        let (ask, asked) = channel();
        thread::spawn(move || {
            let marked = mark.as_deref().and_then(left_behind);
            let mut trees = Trees {
                turned_on: marked.is_some(),
                accessibility,
                mark,
                marked,
            };
            trees.off();
            for asked in asked {
                match asked {
                    Asked::On { done } => {
                        trees.on();
                        // Unheard once whoever asked is gone.
                        let _ = done.send(());
                    }
                    Asked::Off => trees.off(),
                }
            }
        });
        Switch(ask)
    }

    /// Turns the trees on, unless the user has them on. `done` hears once
    /// they are.
    pub fn on(&self, done: Sender<()>) {
        self.ask(Asked::On { done });
    }

    /// Turns them off if this turned them on. Doesn't wait.
    pub fn off(&self) {
        self.ask(Asked::Off);
    }

    fn ask(&self, asked: Asked) {
        self.0.send(asked).expect("the switch outlives its askers");
    }
}

struct Trees {
    accessibility: Accessibility,
    mark: Option<PathBuf>,
    /// The mark while this holds it, locked.
    marked: Option<File>,
    /// Whether the desk turned them on, rather than the user.
    turned_on: bool,
}

impl Trees {
    fn on(&mut self) {
        if (self.accessibility.enabled)() {
            return;
        }
        if let (Some(mark), None) = (&self.mark, &self.marked) {
            match marked(mark) {
                Ok(marked) => self.marked = Some(marked),
                Err(why) => {
                    tracing::error!(%why, path = %mark.display(), "could not note that apps' accessibility was turned on, so it stays on if the desktop dies")
                }
            }
        }
        (self.accessibility.enable)(true);
        self.turned_on = true;
    }

    fn off(&mut self) {
        if !self.turned_on {
            return;
        }
        (self.accessibility.enable)(false);
        // Still on when AT-SPI didn't answer: the next time off tries again.
        if (self.accessibility.enabled)() {
            return;
        }
        self.turned_on = false;
        if let (Some(mark), Some(_locked)) = (&self.mark, self.marked.take()) {
            if let Err(why) = fs::remove_file(mark) {
                tracing::error!(%why, path = %mark.display(), "could not forget that apps' accessibility was turned on, so the next desktop turns it off");
            }
        }
    }
}

/// The mark at `mark`, locked, if a compositor that is gone left it.
fn left_behind(mark: &Path) -> Option<File> {
    File::open(mark)
        .ok()
        .filter(|marked| marked.try_lock().is_ok())
}

fn marked(mark: &Path) -> std::io::Result<File> {
    if let Some(directory) = mark.parent() {
        fs::create_dir_all(directory)?;
    }
    let marked = File::create(mark)?;
    marked.try_lock()?;
    Ok(marked)
}
