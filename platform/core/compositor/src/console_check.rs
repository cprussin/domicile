//! Checks one passphrase for the launcher, which asks on the console when a
//! locked desktop's compositor is gone for good. See
//! `domicile_launch::console_lock`.
//!
//! The process is this program, run with [`CHECK_FLAG`]: the passphrase comes
//! on its stdin and the answer is its exit code.

#![expect(
    clippy::print_stderr,
    reason = "its stderr is the console the launcher asks on"
)]

use std::ffi::OsString;
use std::io::Read;
use std::path::PathBuf;
use std::process::ExitCode;

use domicile_config::Written;
use domicile_launch::console_lock::{CHECK_FLAG, COULD_NOT_CHECK, OPENS, REFUSES};
use domicile_protocol::Passphrase;

use crate::lock::{CouldNotCheck, Verdict, Verifier};
use crate::pam::{Pam, SERVICES};

/// What to check with.
pub struct Asked {
    config: Option<PathBuf>,
    pam_confdir: PathBuf,
}

/// What to check with, when `arguments` start such a process: the flag, then
/// the config or `-` for none, then where PAM services are read from unless it
/// is the machine's.
pub fn asked_for(mut arguments: impl Iterator<Item = OsString>) -> Option<Asked> {
    (arguments.next()? == CHECK_FLAG).then(|| Asked {
        config: arguments
            .next()
            .filter(|config| config != "-")
            .map(PathBuf::from),
        pam_confdir: arguments
            .next()
            .map_or_else(|| PathBuf::from(SERVICES), PathBuf::from),
    })
}

/// Checks the passphrase on stdin.
pub fn check(asked: &Asked) -> ExitCode {
    ExitCode::from(match verdict(asked) {
        Ok(true) => OPENS,
        Ok(false) => REFUSES,
        Err(CouldNotCheck(why)) => {
            eprintln!("{why}");
            COULD_NOT_CHECK
        }
    })
}

fn verdict(asked: &Asked) -> Verdict {
    let mut typed = String::new();
    std::io::stdin()
        .read_to_string(&mut typed)
        .map_err(|why| CouldNotCheck(format!("could not read the passphrase: {why}")))?;
    let could_not = |why: &dyn std::fmt::Display| CouldNotCheck(why.to_string());
    // A config that no longer loads may be why the desktop stopped. The
    // default service is a passphrase too, and lets the person fix it.
    let written = asked
        .config
        .as_ref()
        .and_then(|path| {
            Written::load(path)
                .inspect_err(|why| eprintln!("the config does not load: {why}"))
                .ok()
        })
        .unwrap_or_default();
    Pam::for_this_user(written.config().lock.service(), &asked.pam_confdir)
        .map_err(|why| could_not(&why))?
        .opens_the_desk(&Passphrase::from(typed))
}
