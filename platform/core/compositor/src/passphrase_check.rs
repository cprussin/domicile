//! Checks a passphrase with PAM in a process of its own.
//!
//! The system's PAM modules run in the process that asks PAM. In a separate
//! one, a module that crashes can't take the desktop with it, and what a
//! module leaves in memory goes when the check ends.
//!
//! The process is this program again, run with [`FLAG`]. Its standard input is
//! a socket: the passphrase comes in on it, and the verdict goes back.

use std::ffi::{OsStr, OsString};
use std::fs::File;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::Shutdown;
use std::os::fd::{AsFd, AsRawFd, OwnedFd};
use std::os::unix::net::UnixStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};

use domicile_host::sessions;
use domicile_protocol::Passphrase;
use serde::{Deserialize, Serialize};

use crate::lock::{CouldNotCheck, Verdict, Verifier};
use crate::pam::{self, NoPam, Pam};

/// The first argument of the process that checks. The service and its
/// directory follow.
const FLAG: &str = "--check-passphrase";

/// This program's file, even after an update replaced it: the check has to
/// run on a desk that has been up since before.
const THIS_PROGRAM: &str = "/proc/self/exe";

/// What ends an answer. JSON has none inside it.
const END: u8 = b'\n';

/// What the process answers.
#[derive(Debug, Serialize, Deserialize)]
enum Answer {
    Opens,
    Refuses,
    CouldNotCheck(String),
}

/// PAM through one service, asked in a process of its own.
pub struct CheckedApart {
    /// Says whether the machine declares the service. Its modules never load
    /// here.
    pam: Pam,
    service: String,
    confdir: PathBuf,
}

impl CheckedApart {
    /// [`pam::for_the_desk`], asked apart.
    pub fn for_the_desk(service: &str, confdir: &Path) -> Result<CheckedApart, NoPam> {
        Ok(CheckedApart {
            pam: pam::for_the_desk(service, confdir)?,
            service: service.to_string(),
            confdir: confdir.to_path_buf(),
        })
    }
}

impl Verifier for CheckedApart {
    fn opens_the_desk(&self, passphrase: &Passphrase) -> Verdict {
        let mut command = Command::new(THIS_PROGRAM);
        command.arg(FLAG).arg(&self.service).arg(&self.confdir);
        asked(command, passphrase)
    }

    fn checks_passphrases(&self) -> bool {
        self.pam.checks_passphrases()
    }
}

/// The verdict of `command` on `passphrase`.
fn asked(mut command: Command, passphrase: &Passphrase) -> Verdict {
    let could_not = |doing: &str, why: io::Error| {
        CouldNotCheck(format!("could not {doing} the passphrase check: {why}"))
    };
    let (ours, theirs) = UnixStream::pair().map_err(|why| could_not("set up", why))?;
    let child = sessions::in_its_own_session(&mut command)
        .stdin(OwnedFd::from(theirs))
        .spawn()
        .map_err(|why| could_not("start", why))?;
    // Holds the check's end of the socket, which would keep `answered` waiting
    // on a check that died.
    drop(command);
    answered(ours, child, passphrase).map_err(|why| could_not("finish", why))?
}

/// Gives `child` the passphrase over `socket` and hears its answer.
fn answered(
    mut socket: UnixStream,
    mut child: Child,
    passphrase: &Passphrase,
) -> io::Result<Verdict> {
    let mut said = Vec::new();
    // Up to the answer's end and not the socket's: a process a module leaves
    // behind may hold it open.
    let heard = socket
        .write_all(passphrase.as_str().as_bytes())
        .and_then(|()| socket.shutdown(Shutdown::Write))
        .and_then(|()| BufReader::new(&socket).read_until(END, &mut said));
    let ended = child.wait()?;
    let answer = said
        .strip_suffix(&[END])
        .and_then(|whole| serde_json::from_slice(whole).ok());
    Ok(match answer {
        Some(Answer::Opens) => Ok(true),
        Some(Answer::Refuses) => Ok(false),
        Some(Answer::CouldNotCheck(why)) => Err(CouldNotCheck(why)),
        None => Err(CouldNotCheck(match heard {
            Ok(_) => format!("the passphrase check ended without an answer ({ended})"),
            Err(why) => format!("the passphrase check hung up ({ended}): {why}"),
        })),
    })
}

/// The service and directory to check with, when `arguments` start such a
/// process.
pub fn asked_for(mut arguments: impl Iterator<Item = OsString>) -> Option<(OsString, OsString)> {
    (arguments.next().as_deref() == Some(OsStr::new(FLAG))).then(|| {
        let mut next = || {
            arguments
                .next()
                .expect("the compositor names a service and a directory")
        };
        (next(), next())
    })
}

/// Checks the passphrase on standard input and answers there.
///
/// Call it before starting any thread or process.
pub fn check(service: &OsStr, confdir: &OsStr) -> Result<(), Box<dyn std::error::Error>> {
    stay_out_of_core_dumps()?;
    let mut socket = UnixStream::from(io::stdin().as_fd().try_clone_to_owned()?);
    // Off standard input, so no program a module starts holds or writes to it.
    let null = File::open("/dev/null")?;
    // SAFETY: both are open descriptors, and nothing reads stdin.
    if unsafe { libc::dup2(null.as_raw_fd(), libc::STDIN_FILENO) } < 0 {
        return Err(io::Error::last_os_error().into());
    }
    let mut typed = String::new();
    socket.read_to_string(&mut typed)?;
    let service = service.to_str().ok_or("a service's name is UTF-8")?;
    let verdict = Pam::for_this_user(service, Path::new(confdir))
        .map_err(|why| CouldNotCheck(why.to_string()))
        .and_then(|pam| pam.opens_the_desk(&Passphrase::from(typed)));
    let answer = match verdict {
        Ok(true) => Answer::Opens,
        Ok(false) => Answer::Refuses,
        Err(CouldNotCheck(why)) => Answer::CouldNotCheck(why),
    };
    let mut said = serde_json::to_vec(&answer)?;
    said.push(END);
    socket.write_all(&said)?;
    Ok(())
}

/// Keeps this process's memory, which will hold a passphrase, out of the core
/// dump of a crash and from the user's other processes.
pub fn stay_out_of_core_dumps() -> io::Result<()> {
    // SAFETY: this option reads no pointer.
    match unsafe { libc::prctl(libc::PR_SET_DUMPABLE, 0, 0, 0, 0) } {
        0 => Ok(()),
        _ => Err(io::Error::last_os_error()),
    }
}

#[cfg(test)]
mod tests {
    use std::time::{Duration, Instant};

    use super::*;

    /// The verdict of a check that runs `script`, whose standard input is the
    /// socket.
    fn verdict_of(script: &str) -> Verdict {
        let mut command = Command::new("sh");
        command.args(["-c", script]);
        asked(command, &Passphrase::from("friend"))
    }

    #[test]
    fn a_process_a_module_leaves_behind_holds_up_no_verdict() {
        let started = Instant::now();
        assert_eq!(
            verdict_of(r#"exec 3<&0; sleep 30 & echo '"Opens"' >&0"#),
            Ok(true)
        );
        assert!(started.elapsed() < Duration::from_secs(20));
    }

    #[test]
    fn an_answer_cut_short_opens_nothing() {
        let cut = verdict_of(r#"printf '"Opens"' >&0"#);
        assert!(cut.is_err(), "{cut:?}");
    }
}
