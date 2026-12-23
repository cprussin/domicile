//! What one run knows about its engine's starts: which engine a requested
//! restart stops, and whether the next one leaves out Chromium's flags.
//!
//! A flag chosen in Settings applies as the engine starts, so a bad one can
//! keep the desktop from coming up, where nobody can reach Settings to reset
//! it. After [`TRIES`] early failures in a row the engine starts with
//! `--no-experiments`, which skips the chosen flags and keeps them saved. See
//! `docs/SETTINGS.md#flags`.

use std::io::ErrorKind;
use std::path::Path;
use std::sync::Mutex;
use std::time::Instant;

use crate::restart::{renderer_unavailable, Policy, CLEANLY};
use crate::supervise::{Exit, Handle};

/// Early failures in a row before the engine starts without the flags.
const TRIES: u32 = 2;

/// The engine's switch that skips the flags chosen in Settings.
pub const WITHOUT_FLAGS: &str = "--no-experiments";

/// What an engine's exit means for the next one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    /// Its restart was asked for.
    Asked,
    /// It failed or was closed, and the next one starts as it did.
    Failed,
    /// The next one leaves the chosen flags out, which may be why it failed.
    LeavingOut,
    /// It could not draw, and no flag is to blame. See
    /// [`renderer_unavailable`].
    CannotDraw,
}

/// Shared by the supervisor, which starts engines, and the control socket,
/// which is asked to restart one.
#[derive(Default)]
pub struct EngineStarts(Mutex<State>);

struct Engine {
    handle: Handle,
    started: Instant,
    /// Its start is counted as a failure already. See
    /// [`EngineStarts::stalled`].
    counted: bool,
}

#[derive(Default)]
struct State {
    /// The running engine.
    engine: Option<Engine>,
    /// Its exit was asked for.
    asked: bool,
    /// Failures in a row soon after a start.
    early_failures: u32,
    /// Engines start without the flags.
    without_flags: bool,
}

impl EngineStarts {
    /// Records the engine that just started.
    pub fn started(&self, engine: Handle) {
        let mut state = self.state();
        state.engine = Some(Engine {
            handle: engine,
            started: Instant::now(),
            counted: false,
        });
        state.asked = false;
    }

    /// Asks the running engine to exit, so the supervisor starts another with
    /// the flags as they are chosen now.
    pub fn restart(&self) -> Result<(), String> {
        let mut state = self.state();
        let engine = state
            .engine
            .take()
            .ok_or("the engine is already restarting")?;
        state.asked = true;
        state.early_failures = 0;
        state.without_flags = false;
        engine.handle.stop();
        Ok(())
    }

    /// Records the engine's `exit`, whether or not the desktop was up yet.
    /// `chosen` says whether any flag is chosen. A second call for one engine
    /// counts nothing.
    pub fn exited(&self, exit: &Exit, policy: &Policy, chosen: bool) -> Verdict {
        let mut state = self.state();
        let asked = std::mem::take(&mut state.asked);
        match state.engine.take() {
            _ if asked => Verdict::Asked,
            None => Verdict::Failed,
            Some(engine) => {
                let lived = engine.started.elapsed();
                let early = lived < policy.long_enough;
                match renderer_unavailable(exit, lived, policy) {
                    true if !chosen || state.without_flags => Verdict::CannotDraw,
                    true => {
                        state.without_flags = true;
                        Verdict::LeavingOut
                    }
                    // A closed window, or a start `stalled` counted.
                    false if exit.how == CLEANLY || (engine.counted && early) => Verdict::Failed,
                    false => state.failed(early, chosen),
                }
            }
        }
    }

    /// Records a start that got nowhere with the engine still running. One
    /// that has served for a while is not to blame, and counts nothing.
    pub fn stalled(&self, policy: &Policy, chosen: bool) -> Verdict {
        let mut state = self.state();
        match &mut state.engine {
            Some(engine) if !engine.counted && engine.started.elapsed() < policy.long_enough => {
                engine.counted = true;
                state.failed(true, chosen)
            }
            _ => Verdict::Failed,
        }
    }

    /// Whether the last engine started is still running, as far as is known.
    pub fn has_engine(&self) -> bool {
        self.state().engine.is_some()
    }

    /// Whether engines start without the flags.
    pub fn without_flags(&self) -> bool {
        self.state().without_flags
    }

    fn state(&self) -> std::sync::MutexGuard<'_, State> {
        self.0
            .lock()
            .expect("nothing panics holding the engine's starts")
    }
}

impl State {
    /// Counts a failure, and leaves the flags out after [`TRIES`] early ones.
    fn failed(&mut self, early: bool, chosen: bool) -> Verdict {
        self.early_failures = match early {
            true => self.early_failures + 1,
            false => 0,
        };
        match chosen && !self.without_flags && self.early_failures >= TRIES {
            true => {
                self.without_flags = true;
                Verdict::LeavingOut
            }
            false => Verdict::Failed,
        }
    }
}

/// Whether any of Chromium's flags is chosen in the engine profile `profile`.
/// A profile not made yet has none.
pub fn flags_chosen(profile: &Path) -> Result<bool, String> {
    let path = profile.join("Local State");
    let kept = match std::fs::read_to_string(&path) {
        Ok(kept) => kept,
        Err(why) if why.kind() == ErrorKind::NotFound => return Ok(false),
        Err(why) => return Err(format!("cannot read {}: {why}", path.display())),
    };
    let kept: serde_json::Value = serde_json::from_str(&kept)
        .map_err(|why| format!("{} is not JSON: {why}", path.display()))?;
    Ok(kept
        .pointer("/browser/enabled_labs_experiments")
        .and_then(serde_json::Value::as_array)
        .is_some_and(|flags| !flags.is_empty()))
}
