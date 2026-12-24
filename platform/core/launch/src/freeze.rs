//! Ends a part of the desktop that froze, so it starts again as after a crash.
//!
//! A frozen part is one that leaves a question unanswered for about 30 seconds
//! while its main thread stands still: it never sleeps and wakes. A part that
//! only has a slow answer wakes all the while, and is left alone.
//!
//! A frozen engine freezes the compositor too, which waits for it. So parts
//! are watched in order, and only the first frozen one is ended.

use std::os::fd::{AsRawFd as _, OwnedFd};
use std::sync::mpsc::{channel, Receiver, TryRecvError};
use std::sync::Arc;
use std::time::Duration;

use crate::launcher_log;

/// Asks a part a question its main thread answers. Returns once it has, or
/// once the part is gone, however long that takes.
pub type Ask = Arc<dyn Fn() + Send + Sync>;

/// A running part to watch.
pub struct Part {
    pub what: &'static str,
    pub pid: u32,
    pub pid_fd: OwnedFd,
    pub ask: Ask,
}

/// How long the watch waits.
#[derive(Debug, Clone, Copy)]
pub struct Patience {
    /// Between two questions, and before an unanswered one counts.
    pub between: Duration,
    /// Between two looks at a part that owes an answer.
    pub look: Duration,
    /// Looks in a row that find it standing still before it is frozen. More
    /// than one, since a machine that was itself paused loses time between
    /// two looks.
    pub looks: u32,
    /// For it to end by `SIGABRT`, or start on the core dump that leaves,
    /// before it is killed.
    pub to_abort: Duration,
}

impl Default for Patience {
    fn default() -> Self {
        Patience {
            between: Duration::from_secs(10),
            look: Duration::from_secs(5),
            looks: 3,
            to_abort: Duration::from_secs(5),
        }
    }
}

/// Watches `parts` until one ends, ending the first of them that freezes.
///
/// Name a part before those that wait for it.
pub fn watch(parts: Vec<Part>, patience: &Patience) {
    let mut watched: Vec<Watched> = parts.into_iter().map(Watched::new).collect();
    let mut wait = patience.between;
    while !one_ends_within(&watched, wait) {
        for part in &mut watched {
            part.look();
        }
        // The first that owes an answer and stands still. While it does, the
        // parts after it may only be waiting for it.
        let still = watched.iter().find(|part| part.still > 0);
        if let Some(frozen) = still.filter(|part| part.still >= patience.looks) {
            frozen.end(patience.to_abort);
            return;
        }
        wait = match watched.iter().any(|part| part.owes) {
            true => patience.look,
            false => patience.between,
        };
    }
}

struct Watched {
    part: Part,
    answer: Receiver<()>,
    /// Whether the last question was unanswered at the last look.
    owes: bool,
    /// How often its main thread had gone to sleep by the last look.
    sleeps: Option<u64>,
    /// Looks in a row that found it standing still.
    still: u32,
}

impl Watched {
    fn new(part: Part) -> Watched {
        Watched {
            answer: asked(&part.ask),
            owes: false,
            part,
            sleeps: None,
            still: 0,
        }
    }

    fn look(&mut self) {
        match self.answer.try_recv() {
            Err(TryRecvError::Empty) => {
                let sleeps = sleeps(self.part.pid);
                let stands_still = self.owes && sleeps.is_some() && sleeps == self.sleeps;
                self.still = if stands_still { self.still + 1 } else { 0 };
                self.sleeps = sleeps;
                self.owes = true;
            }
            Ok(()) | Err(TryRecvError::Disconnected) => {
                self.answer = asked(&self.part.ask);
                self.owes = false;
                self.still = 0;
            }
        }
    }

    fn end(&self, to_abort: Duration) {
        let what = self.part.what;
        launcher_log::error(&format!("the {what} froze; ending it, so it starts again"));
        signal(&self.part.pid_fd, libc::SIGABRT);
        let aborted = aborts(
            || readable_within(&[&self.part.pid_fd], to_abort),
            || dumps_core(self.part.pid),
        );
        if !aborted {
            signal(&self.part.pid_fd, libc::SIGKILL);
        }
    }
}

/// Whether an aborted process ends by itself, where `ends` waits a while for
/// it to. One that is writing its core dump is waited for however long that
/// takes, as after a crash: killing it would cut the dump short.
fn aborts(ends: impl Fn() -> bool, dumps_core: impl Fn() -> bool) -> bool {
    loop {
        if ends() {
            return true;
        }
        if !dumps_core() {
            return false;
        }
    }
}

/// Puts the question on a thread of its own, which a frozen part keeps until
/// it ends.
fn asked(ask: &Ask) -> Receiver<()> {
    let (answered, answer) = channel();
    let ask = Arc::clone(ask);
    std::thread::spawn(move || {
        ask();
        // Nobody listens once the watch is over.
        let _ = answered.send(());
    });
    answer
}

/// How often the main thread of `pid` has gone to sleep. `None` for a process
/// a debugger holds, which stands still for it, and for one that ended.
fn sleeps(pid: u32) -> Option<u64> {
    sleeps_in(&std::fs::read_to_string(format!("/proc/{pid}/status")).ok()?)
}

/// The same, from what `/proc/<pid>/status` says.
fn sleeps_in(status: &str) -> Option<u64> {
    match field(status, "TracerPid:")? {
        0 => field(status, "voluntary_ctxt_switches:"),
        _ => None,
    }
}

/// Whether `pid` is writing its core dump.
fn dumps_core(pid: u32) -> bool {
    std::fs::read_to_string(format!("/proc/{pid}/status"))
        .is_ok_and(|status| field(&status, "CoreDumping:") == Some(1))
}

/// The number after `name` in what `/proc/<pid>/status` says.
fn field(status: &str, name: &str) -> Option<u64> {
    status
        .lines()
        .find_map(|line| line.strip_prefix(name))
        .and_then(|value| value.trim().parse().ok())
}

fn one_ends_within(watched: &[Watched], wait: Duration) -> bool {
    let pid_fds: Vec<&OwnedFd> = watched.iter().map(|watched| &watched.part.pid_fd).collect();
    readable_within(&pid_fds, wait)
}

/// Whether a process `pid_fds` name ends within `wait`.
fn readable_within(pid_fds: &[&OwnedFd], wait: Duration) -> bool {
    let mut polled: Vec<libc::pollfd> = pid_fds
        .iter()
        .map(|pid_fd| libc::pollfd {
            fd: pid_fd.as_raw_fd(),
            events: libc::POLLIN,
            revents: 0,
        })
        .collect();
    let wait = i32::try_from(wait.as_millis()).expect("a wait of days is a mistake");
    // SAFETY: `polled` is a live array of `polled.len()` entries.
    let ready = unsafe { libc::poll(polled.as_mut_ptr(), polled.len() as libc::nfds_t, wait) };
    // A signal cuts the wait short, which only means an earlier look.
    ready > 0
}

/// Signals the process `pid_fd` names, unless it ended.
fn signal(pid_fd: &OwnedFd, signal: libc::c_int) {
    // SAFETY: `pidfd_send_signal` takes a pid fd, a signal, no info and no
    // flags, and touches no memory of ours.
    unsafe {
        libc::syscall(
            libc::SYS_pidfd_send_signal,
            pid_fd.as_raw_fd(),
            signal,
            std::ptr::null::<libc::siginfo_t>(),
            0,
        );
    }
}

#[cfg(test)]
mod tests {
    use super::{aborts, sleeps_in};
    use std::cell::Cell;

    fn status(tracer: u32) -> String {
        format!(
            "Name:\tsleep\nState:\tS (sleeping)\nPid:\t812\nTracerPid:\t{tracer}\n\
             voluntary_ctxt_switches:\t7\nnonvoluntary_ctxt_switches:\t3\n"
        )
    }

    #[test]
    fn a_part_nothing_traces_says_how_often_it_slept() {
        assert_eq!(sleeps_in(&status(0)), Some(7));
    }

    #[test]
    fn a_part_writing_its_core_dump_has_as_long_as_it_takes() {
        let waits = Cell::new(0);
        let ends = || {
            waits.set(waits.get() + 1);
            waits.get() == 3
        };
        assert!(aborts(ends, || true));
    }

    #[test]
    fn a_part_that_neither_ends_nor_dumps_did_not_abort() {
        assert!(!aborts(|| false, || false));
    }

    // Never known to stand still, so the watch leaves it alone.
    #[test]
    fn a_part_a_debugger_holds_says_nothing() {
        assert_eq!(sleeps_in(&status(4242)), None);
    }
}
