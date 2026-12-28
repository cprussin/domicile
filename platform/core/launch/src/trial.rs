//! Trying a shell: the desktop serves it with every window still open until
//! the user keeps it or goes back.
//!
//! The launcher holds the trial because it outlives the shells it swaps and
//! what asked for them. Until the user keeps the shell nothing is written, so
//! logging out goes back too. See `docs/architecture/TRYING-A-SHELL.md`.

use std::sync::{Mutex, MutexGuard};

use domicile_control::{ShellTrial, TrialAsk, TrialState};
use domicile_protocol::ShellPackage;

use crate::command_socket::{CardPick, CommandError};
use crate::kept_shell::{same_shell, KeptShells};
use crate::shell_path::Shell;

/// Serves a shell, or says why the engine did not.
pub type Load<'a> = &'a dyn Fn(&Shell) -> Result<(), String>;

/// Shows the user the card over the shell they are trying with `show`, and
/// carries out what they pick. One that fails is told to `failed`. The card
/// comes back after that, and after a change they `ask` for, while the trial is
/// still `on`.
///
/// Returns once the card is gone, or why the engine could not show one.
pub fn follow_card(
    show: &dyn Fn() -> Result<CardPick, CommandError>,
    keep: &dyn Fn() -> Result<(), String>,
    go_back: &dyn Fn() -> Result<(), String>,
    ask: &dyn Fn(&TrialAsk),
    on: &dyn Fn() -> bool,
    failed: &dyn Fn(&str),
) -> Result<(), CommandError> {
    loop {
        let done = match show()? {
            CardPick::Keep => keep().err(),
            CardPick::Back => go_back().err(),
            CardPick::Hidden => None,
            CardPick::Asks(what) => {
                ask(&what);
                match on() {
                    true => continue,
                    false => None,
                }
            }
        };
        match done {
            Some(why) if on() => failed(&why),
            Some(_) | None => return Ok(()),
        }
    }
}

/// The shell a desktop is on when none is being tried.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Own {
    /// The one its command line or config names.
    Configured,
    /// The one the user kept in its place.
    Kept,
}

/// A desktop's trial, if one is on, and what it goes back to.
pub struct Trials {
    /// Held through each change, which may build a shell.
    changing: Mutex<()>,
    now: Mutex<Now>,
    /// What the config names, as the user would run it.
    configured: String,
    /// `None` for a desktop started on a shell by name, which keeps one for
    /// this run alone.
    kept: Option<KeptShells>,
}

struct Now {
    own: Own,
    trying: Option<Trying>,
}

struct Trying {
    /// What the next start runs if the user keeps it.
    named: String,
    before: Shell,
}

impl Trials {
    pub fn new(own: Own, configured: String, kept: Option<KeptShells>) -> Self {
        Self {
            changing: Mutex::new(()),
            now: Mutex::new(Now { own, trying: None }),
            configured,
            kept,
        }
    }

    /// Serves `page`, which `domicile` runs as `named`, until the user keeps
    /// it or goes back. During a trial, going back still goes to the shell
    /// before the first one.
    pub fn try_shell(
        &self,
        page: &Shell,
        named: &str,
        served: &dyn Fn() -> Shell,
        load: Load,
    ) -> Result<(), String> {
        let _changing = self.change();
        let before = match &self.now().trying {
            Some(trying) => trying.before.clone(),
            None => served(),
        };
        load(page)?;
        self.now().trying = Some(Trying {
            named: named.to_string(),
            before,
        });
        Ok(())
    }

    /// Makes the tried shell the desktop's own.
    pub fn keep(&self) -> Result<(), String> {
        let _changing = self.change();
        // Held throughout, so an engine that dies meanwhile ends no trial that
        // is being kept.
        let mut now = self.now();
        let named = match &now.trying {
            Some(trying) => trying.named.clone(),
            None => return Err("no shell is being tried, so there is none to keep".to_string()),
        };
        if let Some(kept) = &self.kept {
            kept.keep(&named)?;
        }
        *now = Now {
            own: match same_shell(&named) == same_shell(&self.configured) {
                true => Own::Configured,
                false => Own::Kept,
            },
            trying: None,
        };
        Ok(())
    }

    /// Serves the shell before the trial, or with none on, the configured one
    /// in place of the kept one. `configured` builds it.
    pub fn go_back(
        &self,
        configured: &dyn Fn() -> Result<Shell, String>,
        load: Load,
    ) -> Result<(), String> {
        let _changing = self.change();
        let (own, before) = {
            let now = self.now();
            (
                now.own,
                now.trying.as_ref().map(|trying| trying.before.clone()),
            )
        };
        match (own, before) {
            (_, Some(before)) => {
                load(&before)?;
                self.now().trying = None;
            }
            (Own::Kept, None) => {
                load(&configured()?)?;
                if let Some(kept) = &self.kept {
                    kept.forget()?;
                }
                self.now().own = Own::Configured;
            }
            (Own::Configured, None) => {
                return Err("the desktop is on its own shell already".to_string())
            }
        }
        Ok(())
    }

    /// Serves `page` in place of whatever is served, which ends a trial.
    pub fn load<E>(&self, page: &Shell, load: &dyn Fn(&Shell) -> Result<(), E>) -> Result<(), E> {
        let _changing = self.change();
        load(page)?;
        self.now().trying = None;
        Ok(())
    }

    /// Serves `page`, a new build of the desktop's `own` shell, unless another
    /// is served. A trial goes back to it.
    pub fn rebuilt(&self, own: Own, page: &Shell, load: Load) -> Result<(), String> {
        let _changing = self.change();
        {
            let mut now = self.now();
            if now.own != own {
                return Ok(());
            }
            if let Some(trying) = &mut now.trying {
                trying.before = page.clone();
                return Ok(());
            }
        }
        load(page)
    }

    /// Serves the shell before the trial after the compositor died, as the
    /// tried one may be why. Answers whether one was on. It stays on when that
    /// shell does not load, so the user can still go back.
    pub fn back_after_a_crash(&self, load: Load) -> Result<bool, String> {
        // With none on, a change under way may wait for this compositor.
        if !self.on() {
            return Ok(false);
        }
        let _changing = self.change();
        let before = self
            .now()
            .trying
            .as_ref()
            .map(|trying| trying.before.clone());
        let Some(before) = before else {
            return Ok(false);
        };
        load(&before)?;
        self.now().trying = None;
        Ok(true)
    }

    /// Ends the trial after the engine died, and gives the shell to start
    /// again on: the tried one may be why.
    pub fn crashed(&self) -> Option<Shell> {
        self.now().trying.take().map(|trying| trying.before)
    }

    /// The kept shell did not start, so this run is on the configured one. It
    /// stays kept: the next start may have a network to fetch it with.
    pub fn kept_did_not_start(&self) {
        self.now().own = Own::Configured;
    }

    /// The shell the desktop is on when none is being tried.
    pub fn own(&self) -> Own {
        self.now().own
    }

    /// Whether a shell is being tried.
    pub fn on(&self) -> bool {
        self.now().trying.is_some()
    }

    /// What the tried shell runs as, if one is on.
    pub fn trying(&self) -> Option<String> {
        self.now()
            .trying
            .as_ref()
            .map(|trying| trying.named.clone())
    }

    /// What the desktop is on, while it serves `served`.
    pub fn state(&self, served: &Shell) -> ShellTrial {
        let now = self.now();
        let shell = shown(&served.package);
        let (state, shell, back_to) = match (&now.trying, now.own) {
            (Some(trying), _) => {
                let before = shown(&trying.before.package);
                let (shell, before) = match shell == before {
                    true => (
                        versioned(shell, &served.package),
                        versioned(before, &trying.before.package),
                    ),
                    false => (shell, before),
                };
                (TrialState::Trying, shell, Some(before))
            }
            (None, Own::Kept) => (TrialState::Kept, shell, Some(shown_spec(&self.configured))),
            (None, Own::Configured) => (TrialState::Configured, shell, None),
        };
        ShellTrial {
            state,
            shell,
            back_to,
        }
    }

    fn change(&self) -> MutexGuard<'_, ()> {
        self.changing
            .lock()
            .expect("nothing panics changing the shell")
    }

    fn now(&self) -> MutexGuard<'_, Now> {
        self.now.lock().expect("nothing panics holding the trial")
    }
}

/// A shell's name for a person to read: "Harbor" for `harbor-shell`.
fn shown(package: &ShellPackage) -> String {
    match &package.name {
        Some(name) => title(name),
        None => shown_spec(&package.spec),
    }
}

/// `name` with the version `package` runs at, if it names one: "Harbor 1.1.0".
fn versioned(name: String, package: &ShellPackage) -> String {
    match package.spec.rsplit_once('@') {
        Some((shell, version)) if !shell.is_empty() && !version.contains('/') => {
            format!("{name} {version}")
        }
        _ => name,
    }
}

/// [`shown`], from what `domicile` runs: a package or a path.
fn shown_spec(spec: &str) -> String {
    let path = match spec.starts_with('/') {
        // `/home/me/my-desktop/shell.js` is the desktop in `my-desktop`.
        true => match spec.rsplit_once('/') {
            Some((directory, file)) if file.contains('.') => directory,
            _ => spec,
        },
        false => spec,
    };
    title(path)
}

fn title(name: &str) -> String {
    let last = name
        .trim_end_matches('/')
        .rsplit(['/', ':'])
        .next()
        .expect("a split has a part");
    let unversioned = last.split('@').next().expect("a split has a part");
    let bare = unversioned
        .strip_suffix("-shell")
        .or_else(|| unversioned.strip_prefix("shell-"))
        .unwrap_or(unversioned);
    let spaced = bare.replace(['-', '_'], " ");
    let mut letters = spaced.chars();
    match letters.next() {
        Some(first) => first.to_uppercase().chain(letters).collect(),
        None => name.to_string(),
    }
}
