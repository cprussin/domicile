//! The prompt on the console of a desktop that ended locked, over a
//! pseudoterminal.

use std::fs::File;
use std::io::{Read, Write};
use std::os::fd::{AsFd, AsRawFd, FromRawFd, OwnedFd};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver};
use std::sync::Arc;
use std::time::Duration;

use domicile_launch::console_lock::{hold, Checked, LetGo};

/// Someone at a console that is being held.
struct Console {
    keyboard: File,
    console: OwnedFd,
    ended: Arc<AtomicBool>,
    let_go: Receiver<std::io::Result<LetGo>>,
    /// Each passphrase that was checked.
    checked: Receiver<String>,
}

impl Console {
    /// Holds a console that `"friend"` opens, and `"broken"` cannot be checked
    /// against.
    fn held() -> Console {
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
        let (says, let_go) = channel();
        let (checks, checked) = channel();
        let ended = Arc::new(AtomicBool::new(false));
        std::thread::spawn({
            let console = console.try_clone().expect("the console clones");
            let ended = Arc::clone(&ended);
            move || {
                let held = hold(
                    console.as_fd(),
                    &mut |typed| {
                        checks.send(typed.as_str().to_string()).unwrap();
                        match typed.as_str() {
                            "friend" => Checked::Opens,
                            "broken" => Checked::CouldNotCheck,
                            _ => Checked::Refuses,
                        }
                    },
                    &|| ended.load(Ordering::Relaxed),
                );
                says.send(held).unwrap();
            }
        });
        Console {
            keyboard,
            console,
            ended,
            let_go,
            checked,
        }
    }

    /// Reads up to the next prompt, and returns what the console showed.
    fn prompted(&mut self) -> String {
        let mut shown = String::new();
        let mut byte = [0];
        while !shown.ends_with("Password: ") {
            self.keyboard
                .read_exact(&mut byte)
                .expect("the console shows");
            shown.push(char::from(byte[0]));
        }
        shown
    }

    fn types(&mut self, keys: &[u8]) {
        self.keyboard.write_all(keys).expect("the keyboard types");
    }

    fn checked(&self) -> String {
        self.checked
            .recv_timeout(Duration::from_secs(10))
            .expect("a passphrase is checked")
    }

    fn let_go(&self) -> LetGo {
        self.let_go
            .recv_timeout(Duration::from_secs(10))
            .expect("the console is let go of")
            .expect("the console was there")
    }

    /// The console's modes.
    fn modes(&self) -> libc::termios {
        // SAFETY: all-zero is a valid `termios`, and the descriptor is open.
        unsafe {
            let mut modes = std::mem::zeroed();
            assert_eq!(libc::tcgetattr(self.console.as_raw_fd(), &mut modes), 0);
            modes
        }
    }
}

#[test]
fn only_the_passphrase_gives_the_console_back() {
    let mut console = Console::held();
    console.prompted();
    console.types(b"wrong\n");
    assert_eq!(console.checked(), "wrong");
    assert!(console.prompted().contains("Wrong password."));
    console.types(b"broken\n");
    assert_eq!(console.checked(), "broken");
    assert!(console.prompted().contains("couldn't be checked"));
    assert!(console.let_go.try_recv().is_err());
}

#[test]
fn the_passphrase_gives_the_console_back_as_it_was() {
    let mut console = Console::held();
    let shown = console.prompted();
    assert!(shown.contains("This desktop was locked"), "{shown}");
    console.types(b"friend\n");
    assert_eq!(console.let_go(), LetGo::Opened);
    let modes = console.modes();
    assert_ne!(modes.c_lflag & libc::ECHO, 0);
    assert_ne!(modes.c_lflag & libc::ISIG, 0);
}

/// Ctrl+C, Ctrl+Z and Ctrl+\\ are characters, and Ctrl+D an empty line.
#[test]
fn no_key_gets_past_the_prompt() {
    let mut console = Console::held();
    console.prompted();
    assert_eq!(console.modes().c_lflag & (libc::ISIG | libc::ECHO), 0);
    console.types(b"\x04");
    assert_eq!(console.checked(), "");
    console.prompted();
    console.types(b"\x03\x1a\x1c\n");
    assert_eq!(console.checked(), "\x03\x1a\x1c");
    console.prompted();
    console.types(b"friend\n");
    assert_eq!(console.checked(), "friend");
    assert_eq!(console.let_go(), LetGo::Opened);
}

#[test]
fn a_session_that_ends_takes_the_prompt_with_it() {
    let mut console = Console::held();
    console.prompted();
    console.ended.store(true, Ordering::Relaxed);
    assert_eq!(console.let_go(), LetGo::SessionEnded);
}

#[test]
fn a_console_that_hangs_up_ends_the_prompt() {
    let mut console = Console::held();
    console.prompted();
    let Console {
        keyboard, let_go, ..
    } = console;
    drop(keyboard);
    assert_eq!(
        let_go
            .recv_timeout(Duration::from_secs(10))
            .unwrap()
            .unwrap(),
        LetGo::SessionEnded
    );
}

/// Guessing on the console waits as it does on the lock screen, and nothing
/// typed during the wait counts.
#[test]
fn a_third_wrong_password_starts_a_wait() {
    let mut console = Console::held();
    for _ in 0..3 {
        console.prompted();
        console.types(b"wrong\n");
        console.checked();
    }
    let asked = std::time::Instant::now();
    console.types(b"friend\n");
    assert!(console.prompted().contains("Try again in 5 seconds."));
    assert!(asked.elapsed() >= Duration::from_secs(4));
    assert!(console.checked.try_recv().is_err());
}

/// Ctrl+S is a character too, rather than holding the prompt back.
#[test]
fn a_paused_console_still_asks() {
    let mut console = Console::held();
    console.prompted();
    console.types(b"\x13\n");
    assert_eq!(console.checked(), "\x13");
    console.prompted();
    console.types(b"friend\n");
    assert_eq!(console.let_go(), LetGo::Opened);
}
