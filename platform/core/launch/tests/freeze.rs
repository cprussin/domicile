//! Ending a part of the desktop that froze.
//!
//! The parts are real `/bin/sh` processes, because what tells a frozen one
//! apart is what the kernel says of it.

use std::os::fd::{FromRawFd as _, OwnedFd};
use std::os::unix::process::ExitStatusExt as _;
use std::process::{Child, Command};
use std::sync::Arc;
use std::time::Duration;

use domicile_launch::freeze::{watch, Ask, Part, Patience};

/// Short, so a freeze shows in about a second.
const PATIENCE: Patience = Patience {
    between: Duration::from_millis(100),
    look: Duration::from_millis(200),
    looks: 3,
    to_abort: Duration::from_millis(300),
};

/// A part that stands still.
const STILL: &str = "exec sleep 60";

/// A part that keeps waking.
const AWAKE: &str = "while :; do sleep 0.01; done";

fn part(script: &str) -> Child {
    Command::new("/bin/sh")
        .args(["-c", script])
        .spawn()
        .expect("it starts")
}

fn watched(what: &'static str, child: &Child, ask: Ask) -> Part {
    // SAFETY: `pidfd_open` returns a new fd, which nothing else owns.
    let pid_fd = unsafe {
        let fd = libc::syscall(libc::SYS_pidfd_open, child.id() as libc::pid_t, 0);
        assert!(fd >= 0, "a child has a pid fd");
        OwnedFd::from_raw_fd(fd as i32)
    };
    Part {
        what,
        pid: child.id(),
        pid_fd,
        ask,
    }
}

fn answers() -> Ask {
    Arc::new(|| {})
}

fn never_answers() -> Ask {
    Arc::new(|| std::thread::sleep(Duration::from_secs(60)))
}

/// Ends `child` after a while in which a frozen part would have been ended,
/// and returns the signal that ended it.
fn ended_in_a_while(child: &mut Child) -> Option<i32> {
    std::thread::sleep(Duration::from_secs(2));
    child.kill().expect("it is signaled");
    child.wait().expect("it is reaped").signal()
}

#[test]
fn a_part_that_stands_still_and_owes_an_answer_is_ended() {
    let mut engine = part(STILL);
    watch(vec![watched("engine", &engine, never_answers())], &PATIENCE);
    assert_eq!(
        engine.wait().expect("it is reaped").signal(),
        Some(libc::SIGABRT)
    );
}

#[test]
fn a_stopped_part_which_takes_no_other_signal_is_killed() {
    let mut engine = part(STILL);
    // SAFETY: signals this test's own child, which is not reaped yet.
    unsafe { libc::kill(engine.id() as libc::pid_t, libc::SIGSTOP) };
    watch(vec![watched("engine", &engine, never_answers())], &PATIENCE);
    assert_eq!(
        engine.wait().expect("it is reaped").signal(),
        Some(libc::SIGKILL)
    );
}

#[test]
fn only_the_part_the_others_wait_for_is_ended() {
    let mut engine = part(STILL);
    let mut compositor = part(STILL);
    watch(
        vec![
            watched("engine", &engine, never_answers()),
            watched("compositor", &compositor, never_answers()),
        ],
        &PATIENCE,
    );
    assert_eq!(
        engine.wait().expect("it is reaped").signal(),
        Some(libc::SIGABRT)
    );
    assert_eq!(compositor.try_wait().expect("it can be asked"), None);
    assert_eq!(ended_in_a_while(&mut compositor), Some(libc::SIGKILL));
}

#[test]
fn a_part_that_froze_under_one_that_answers_is_ended() {
    let mut engine = part(STILL);
    let mut compositor = part(STILL);
    watch(
        vec![
            watched("engine", &engine, answers()),
            watched("compositor", &compositor, never_answers()),
        ],
        &PATIENCE,
    );
    assert_eq!(
        compositor.wait().expect("it is reaped").signal(),
        Some(libc::SIGABRT)
    );
    assert_eq!(engine.try_wait().expect("it can be asked"), None);
    assert_eq!(ended_in_a_while(&mut engine), Some(libc::SIGKILL));
}

/// Runs `script` under the watch for a while, and returns the signal that
/// ended it: `SIGKILL` from the test, or `SIGABRT` from the watch.
fn left_alone(script: &str, ask: Ask) -> Option<i32> {
    let mut engine = part(script);
    let engine_part = watched("engine", &engine, ask);
    let watching = std::thread::spawn(move || watch(vec![engine_part], &PATIENCE));
    let ended = ended_in_a_while(&mut engine);
    // The part's end ends the watch.
    watching.join().expect("the watch ends");
    ended
}

#[test]
fn a_part_that_answers_is_left_alone() {
    assert_eq!(left_alone(STILL, answers()), Some(libc::SIGKILL));
}

#[test]
fn a_part_with_a_slow_answer_that_keeps_waking_is_left_alone() {
    assert_eq!(left_alone(AWAKE, never_answers()), Some(libc::SIGKILL));
}

#[test]
fn a_part_a_debugger_holds_is_left_alone() {
    let mut engine = part(STILL);
    let pid = engine.id() as libc::pid_t;
    let nothing = std::ptr::null_mut::<libc::c_void>();
    // SAFETY: traces this test's own child, and touches no memory of ours.
    let seized = unsafe { libc::ptrace(libc::PTRACE_SEIZE, pid, nothing, nothing) };
    assert_eq!(seized, 0, "it is traced");
    let engine_part = watched("engine", &engine, never_answers());
    let watching = std::thread::spawn(move || watch(vec![engine_part], &PATIENCE));
    assert_eq!(ended_in_a_while(&mut engine), Some(libc::SIGKILL));
    watching.join().expect("the watch ends");
}
