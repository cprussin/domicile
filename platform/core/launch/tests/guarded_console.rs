//! `domicile` started from a shell on a console, with stand-ins for the engine
//! and the compositor: how the console goes back to the shell.

use std::fs::File;
use std::io::{Read, Write};
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
use std::os::unix::fs::PermissionsExt;
use std::os::unix::process::CommandExt;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{channel, Receiver};
use std::time::{Duration, Instant};

const ENGINE: &str = r#"#!/bin/sh
for given in "$@"; do
  case "$given" in --domicile-broker-socket=*) : > "${given#*=}" ;; esac
done
exec sleep 60
"#;

/// Takes the password in the config it is given to check with. Run as the
/// desk's compositor, it says what `SAYS` holds about the lock, keeps a config
/// with `friend` as the password, comes up, and crashes.
const COMPOSITOR: &str = r#"#!/bin/sh
if [ "$1" = --check-console-passphrase ]; then
  [ "$(cat)" = "$(cat "$2")" ] && exit 40
  exit 41
fi
printf %s "$SAYS" >&0
while [ $# -gt 0 ]; do
  case "$1" in --chrome-socket) chrome=$2 ;; --session) session=$2 ;; --kept-config) kept=$2 ;; esac
  shift
done
printf friend > "$kept"
printf '{"protocol":1,"chrome_socket":"%s","wayland_display":"w","chrome_wayland_display":"c"}' "$chrome" > "$session"
sleep 0.5
kill -9 $$
"#;

/// What the compositor says once it locks.
const LOCKED: &str = "l";
const NEVER_LOCKED: &str = "";

/// What the shell on the console says once it has the console back.
const SHELL: &str = "the shell is back";

/// Someone at a console where a desktop runs.
struct Console {
    keyboard: File,
    shown: String,
    shows: Receiver<u8>,
    shell: Child,
    _home: tempfile::TempDir,
}

impl Console {
    /// A shell on a console, running a script that runs `domicile`, whose
    /// compositor says `says` about the lock and crashes.
    fn started(says: &str) -> Console {
        let home = tempfile::tempdir().expect("a directory");
        let at = |name: &str| home.path().join(name);
        for made in ["engine", "run", "shell"] {
            std::fs::create_dir(at(made)).expect("a directory");
        }
        program(&at("engine/chrome"), ENGINE);
        program(&at("compositor"), COMPOSITOR);
        std::fs::write(at("shell/shell.js"), "export {};\n").expect("a shell");
        // The config's own shell, which the user is never asked about.
        std::fs::create_dir_all(at("config/domicile")).expect("a directory");
        std::fs::write(
            at("config/domicile/domicile.json"),
            format!(r#"{{"shell":{:?}}}"#, at("shell/shell.js")),
        )
        .expect("a config");

        let (keyboard, console) = a_console();
        // `-m` has the shell do as one at a login does: a job of its own for
        // each command, and the console back once that job stops or ends.
        // `; :` keeps the script's shell from becoming `domicile`.
        let mut shell = Command::new("bash");
        shell
            .args([
                "-mc",
                r#"sh -c '"$0"; :' "$0"; echo "$1"; sleep 60"#,
                env!("CARGO_BIN_EXE_domicile"),
            ])
            .arg(SHELL)
            // None of the session these tests run in: a desktop on a console
            // tells the user manager on the session bus about itself.
            .env_clear()
            .env("PATH", std::env::var_os("PATH").expect("there is a PATH"))
            .env("DOMICILE_COMPOSITOR", at("compositor"))
            .env("DOMICILE_ENGINE", at("engine"))
            .env("DOMICILE_OWN_SCREEN", at("own-screen"))
            .env("DOMICILE_SOFTWARE_COMPOSITING", "no")
            .env("HOME", home.path())
            .env("OZONE", "drm")
            .env("SAYS", says)
            .env("XDG_CONFIG_HOME", at("config"))
            .env("XDG_RUNTIME_DIR", at("run"))
            .env("XDG_STATE_HOME", at("state"))
            .stdin(Stdio::from(console.try_clone().expect("it clones")))
            .stdout(Stdio::from(console.try_clone().expect("it clones")))
            .stderr(Stdio::from(console));
        // SAFETY: both calls are async-signal-safe. Stdin is the console.
        unsafe {
            shell.pre_exec(|| {
                if libc::setsid() < 0 || libc::ioctl(0, libc::TIOCSCTTY, 0) < 0 {
                    return Err(std::io::Error::last_os_error());
                }
                Ok(())
            });
        }
        let shell = shell.spawn().expect("bash starts");

        let (says, shows) = channel();
        let mut screen = keyboard.try_clone().expect("it clones");
        std::thread::spawn(move || {
            let mut byte = [0];
            while matches!(screen.read(&mut byte), Ok(1)) && says.send(byte[0]).is_ok() {}
        });
        Console {
            keyboard,
            shown: String::new(),
            shows,
            shell,
            _home: home,
        }
    }

    fn types(&mut self, keys: &[u8]) {
        self.keyboard.write_all(keys).expect("the keyboard types");
    }

    /// Waits for `what`, and returns what came since the last wait.
    fn until(&mut self, what: &str) -> String {
        let asked = Instant::now();
        while !self.shown.ends_with(what) {
            let left = Duration::from_secs(60).saturating_sub(asked.elapsed());
            match self.shows.recv_timeout(left) {
                Ok(byte) => self.shown.push(char::from(byte)),
                Err(why) => panic!("no {what:?} ({why}):\n{}", self.shown),
            }
        }
        std::mem::take(&mut self.shown)
    }
}

impl Drop for Console {
    fn drop(&mut self) {
        // Its end hangs up the console, which ends the desktop.
        let _ = self.shell.kill();
        let _ = self.shell.wait();
    }
}

fn a_console() -> (File, OwnedFd) {
    let (mut keyboard, mut console) = (0, 0);
    // SAFETY: both are live, and the rest may be null.
    let opened = unsafe {
        libc::openpty(
            &mut keyboard,
            &mut console,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    };
    assert_eq!(opened, 0, "{}", std::io::Error::last_os_error());
    // SAFETY: `openpty` just opened both, and nothing else owns them.
    let (keyboard, console) =
        unsafe { (File::from_raw_fd(keyboard), OwnedFd::from_raw_fd(console)) };
    for end in [keyboard.as_raw_fd(), console.as_raw_fd()] {
        // SAFETY: a call on an open descriptor. No child keeps either end.
        unsafe { libc::fcntl(end, libc::F_SETFD, libc::FD_CLOEXEC) };
    }
    (keyboard, console)
}

fn program(path: &Path, script: &str) {
    std::fs::write(path, script).expect("a program");
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).expect("it is ours");
}

/// Between two compositors the console has its keys back. None of them
/// reaches the shell, and the one that ends the desktop leaves the question.
#[test]
fn a_locked_desktop_asks_before_the_shell_is_back() {
    let mut console = Console::started(LOCKED);
    console.until("failure 1 of 5");
    console.types(b"\x1a\x1c");
    console.until("failure 2 of 5");
    console.types(b"\x03");
    let shown = console.until("Password: ");
    assert!(!shown.contains(SHELL), "{shown}");
    console.types(b"wrong\n");
    let shown = console.until("Password: ");
    assert!(shown.contains("Wrong password."), "{shown}");
    assert!(!shown.contains(SHELL), "{shown}");
    console.types(b"friend\n");
    console.until(SHELL);
}

#[test]
fn an_unlocked_desktop_gives_the_console_back_unasked() {
    let mut console = Console::started(NEVER_LOCKED);
    console.until("failure 1 of 5");
    console.types(b"\x03");
    let shown = console.until(SHELL);
    assert!(!shown.contains("Password"), "{shown}");
}

/// A logout ends the shell too, so it waits for no answer.
#[test]
fn a_logout_ends_a_locked_desktop_unasked() {
    let mut console = Console::started(LOCKED);
    console.until("failure 1 of 5");
    // SAFETY: calls on an open descriptor and on the group in front, which is
    // `domicile` alone.
    unsafe {
        let desktop = libc::tcgetpgrp(console.keyboard.as_raw_fd());
        assert_eq!(libc::kill(desktop, libc::SIGTERM), 0);
    }
    let shown = console.until(SHELL);
    assert!(!shown.contains("Password"), "{shown}");
}
