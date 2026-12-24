//! Keeps a desktop that ends while locked from handing its console to whoever
//! is there.
//!
//! A desktop started from a login shell on a text console ends back at that
//! shell. When it ends locked, because its parts kept crashing or somebody
//! pressed Ctrl+C between two of them, the launcher asks for the passphrase on
//! the console first. See `docs/LOCK.md`.

use std::io::{ErrorKind, Read, Write};
use std::os::fd::{AsFd, AsRawFd, BorrowedFd};
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use domicile_host::unlock_backoff::Backoff;
use domicile_protocol::Passphrase;

use crate::kept_lock::KeptLock;
use crate::spawn::compositor_with;
use crate::supervise::{answered, session_ends, stay_in_front, Front};

/// Starts the compositor's program as the check of one passphrase, given on
/// stdin. Its exit code is one of the three below; any other is a check that
/// failed.
pub const CHECK_FLAG: &str = "--check-console-passphrase";
/// The passphrase is right. Not 0, which a program that ignored the flag would
/// exit with.
pub const OPENS: u8 = 40;
pub const REFUSES: u8 = 41;
pub const COULD_NOT_CHECK: u8 = 42;

/// How often a wait for the console looks for the session's end.
const ASK_EVERY: Duration = Duration::from_millis(200);

/// What came of one passphrase.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Checked {
    Opens,
    Refuses,
    /// The check says why itself, on the console.
    CouldNotCheck,
}

/// Why the console is let go of.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LetGo {
    Opened,
    /// The login session is ending, or its console is gone, so nobody can use
    /// the shell behind it.
    SessionEnded,
}

/// Asks for the passphrase on `console` until `check` takes it.
///
/// `ended` says whether the login session was asked to end. No key ends the
/// prompt: Ctrl+C, Ctrl+Z and the like are characters while it is up.
pub fn hold(
    console: BorrowedFd,
    check: &mut dyn FnMut(&Passphrase) -> Checked,
    ended: &dyn Fn() -> bool,
) -> std::io::Result<LetGo> {
    let _quiet = Quiet::on(console)?;
    let mut said = std::fs::File::from(console.try_clone_to_owned()?);
    let mut backoff = Backoff::default();
    writeln!(
        said,
        "\nThis desktop was locked when it stopped. Enter your password to use this console."
    )?;
    loop {
        let until = Instant::now() + backoff.wait(Instant::now());
        while Instant::now() < until {
            if ended() {
                return Ok(LetGo::SessionEnded);
            }
            std::thread::sleep(ASK_EVERY);
        }
        // What was typed during the wait is not an answer to the next prompt.
        flush(console);
        write!(said, "Password: ")?;
        said.flush()?;
        let Some(typed) = line(console, ended)? else {
            return Ok(LetGo::SessionEnded);
        };
        writeln!(said)?;
        match check(&typed) {
            Checked::Opens => return Ok(LetGo::Opened),
            Checked::Refuses => writeln!(said, "Wrong password.")?,
            Checked::CouldNotCheck => writeln!(
                said,
                "Your password couldn't be checked. Sign in on another console to fix it."
            )?,
        }
        let wait = backoff.failed(Instant::now());
        if !wait.is_zero() {
            writeln!(said, "Try again in {} seconds.", wait.as_secs())?;
        }
    }
}

/// One line typed at `console`, or `None` once the session is over.
fn line(console: BorrowedFd, ended: &dyn Fn() -> bool) -> std::io::Result<Option<Passphrase>> {
    let mut typed = [0; 4096];
    let mut reading = std::fs::File::from(console.try_clone_to_owned()?);
    loop {
        if ended() {
            return Ok(None);
        }
        let mut polled = libc::pollfd {
            fd: console.as_raw_fd(),
            events: libc::POLLIN,
            revents: 0,
        };
        // SAFETY: `polled` is one live entry.
        let ready = unsafe { libc::poll(&mut polled, 1, ASK_EVERY.as_millis() as libc::c_int) };
        if polled.revents & (libc::POLLHUP | libc::POLLERR | libc::POLLNVAL) != 0 {
            return Ok(None);
        }
        if ready > 0 {
            return match reading.read(&mut typed) {
                // The line, whole: the console hands over one at a time. Not
                // UTF-8 is no password PAM is offered elsewhere either.
                Ok(read) => Ok(Some(Passphrase::from(
                    String::from_utf8_lossy(&typed[..read]).trim_end_matches('\n'),
                ))),
                Err(why) if why.kind() == ErrorKind::Interrupted => continue,
                Err(why) => Err(why),
            };
        }
    }
}

/// Drops what was typed and not read.
fn flush(console: BorrowedFd) {
    // SAFETY: a call on an open descriptor. It fails only on a console that is
    // gone, which the next read finds.
    unsafe { libc::tcflush(console.as_raw_fd(), libc::TCIFLUSH) };
}

/// A console that shows nothing typed and takes no key as a signal, until
/// dropped.
struct Quiet<'a> {
    console: BorrowedFd<'a>,
    before: libc::termios,
}

impl<'a> Quiet<'a> {
    fn on(console: BorrowedFd<'a>) -> std::io::Result<Quiet<'a>> {
        // SAFETY: all-zero is a valid `termios`, filled in below.
        let mut before: libc::termios = unsafe { std::mem::zeroed() };
        // SAFETY: an open descriptor and a live `termios`.
        if unsafe { libc::tcgetattr(console.as_raw_fd(), &mut before) } < 0 {
            return Err(std::io::Error::last_os_error());
        }
        let mut quiet = before;
        quiet.c_lflag &= !(libc::ISIG | libc::IEXTEN | libc::ECHO | libc::ECHONL);
        quiet.c_lflag |= libc::ICANON;
        // Enter sends a newline, whatever crashed left behind.
        quiet.c_iflag |= libc::ICRNL;
        // Ctrl+S would hold back the prompt, and with it everything here.
        quiet.c_iflag &= !(libc::IGNCR | libc::INLCR | libc::IXON);
        // The check runs in the background, and may say why it failed.
        quiet.c_lflag &= !libc::TOSTOP;
        // SAFETY: a call on an open descriptor. Resumes what an earlier Ctrl+S
        // held back.
        unsafe { libc::tcflow(console.as_raw_fd(), libc::TCOON) };
        set(console, &quiet)?;
        Ok(Quiet { console, before })
    }
}

impl Drop for Quiet<'_> {
    fn drop(&mut self) {
        // It fails only on a console that is gone.
        let _ = set(self.console, &self.before);
    }
}

/// Sets `console`'s modes, dropping what was typed and not read, so none of it
/// reaches the shell.
fn set(console: BorrowedFd, modes: &libc::termios) -> std::io::Result<()> {
    // SAFETY: an open descriptor and a live `termios`.
    match unsafe { libc::tcsetattr(console.as_raw_fd(), libc::TCSAFLUSH, modes) } {
        0 => Ok(()),
        _ => Err(std::io::Error::last_os_error()),
    }
}

/// The console a desktop was started on, kept from whoever is there if the
/// desktop ends locked. The question is asked on drop, so a panic asks it too.
pub struct GuardedConsole<'a> {
    kept_lock: &'a Mutex<KeptLock>,
    compositor: &'a Path,
    kept_config: &'a Path,
    /// Given back after the question.
    _front: Front,
}

impl<'a> GuardedConsole<'a> {
    /// Guards the console on stdin. `compositor` checks the passphrase as its
    /// lock does, with the config it kept at `kept_config`: the one the lock
    /// used, whatever the user's file says since.
    pub fn new(
        kept_lock: &'a Mutex<KeptLock>,
        compositor: &'a Path,
        kept_config: &'a Path,
    ) -> GuardedConsole<'a> {
        GuardedConsole {
            kept_lock,
            compositor,
            kept_config,
            _front: stay_in_front(),
        }
    }
}

impl Drop for GuardedConsole<'_> {
    fn drop(&mut self) {
        // A state nobody can read counts as locked.
        let locked = self.kept_lock.lock().map_or(true, |mut kept| kept.locked());
        if locked && !session_ends() {
            hold_this_console(self.compositor, self.kept_config);
        }
    }
}

/// Asks for the passphrase on this process's console, checked by `compositor`
/// as the lock is, and returns once the console may be given back.
///
/// A console that cannot be asked on is kept until the session ends.
fn hold_this_console(compositor: &Path, kept_config: &Path) {
    let check = compositor_with(
        compositor,
        vec![CHECK_FLAG.into(), kept_config.into()],
        Vec::new(),
    );
    let held = hold(
        std::io::stdin().as_fd(),
        &mut |typed| match answered(&check, typed.as_str().as_bytes()) {
            Ok(Some(code)) if code == i32::from(OPENS) => Checked::Opens,
            Ok(Some(code)) if code == i32::from(REFUSES) => Checked::Refuses,
            Ok(_) => Checked::CouldNotCheck,
            Err(why) => {
                crate::launcher_log::error(&format!("cannot check the password: {why}"));
                Checked::CouldNotCheck
            }
        },
        &session_ends,
    );
    if let Err(why) = held {
        crate::launcher_log::error(&format!(
            "cannot ask for the password on this console: {why}"
        ));
        while !session_ends() {
            std::thread::sleep(ASK_EVERY);
        }
    }
}
