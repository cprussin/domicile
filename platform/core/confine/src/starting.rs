//! Starts a program confined, and stays beside it: to answer for it
//! ([`crate::own_maps`]), to pass on signals, and to end as it does, with all
//! it started.

use std::convert::Infallible;
use std::io;
use std::mem::{size_of, zeroed};
use std::os::fd::{AsFd, AsRawFd, FromRawFd, OwnedFd, RawFd};
use std::os::unix::net::UnixStream;
use std::os::unix::process::CommandExt;
use std::process::{Command, ExitCode};
use std::time::{Duration, Instant};

use crate::arguments::Asked;
use crate::left_behind::{ended, Children};
use crate::{checked, confine, own_maps, signaled_with_the_parent, ConfineError};

/// What asks a program to stop.
const STOPPING: [libc::c_int; 4] = [libc::SIGHUP, libc::SIGINT, libc::SIGQUIT, libc::SIGTERM];

/// Says that what asked for the program is gone.
const ORPHANED: libc::c_int = libc::SIGUSR1;

/// How long a program asked to stop has to do it.
const TO_STOP: Duration = Duration::from_secs(5);

/// What a shell exits with for a program a signal ended, less the signal.
const SIGNALED: i32 = 128;

/// Runs what is `asked` for, and returns what it exits with. In the confined
/// process, returns only when that can't run, with why.
///
/// Call it from the only thread.
pub fn run(asked: &Asked) -> Result<ExitCode, ConfineError> {
    // Held back from here on, to be passed on. The program gets them again.
    let signals = Signals::held()?;
    signaled_with_the_parent(ORPHANED)?;
    let children = Children::adopted()?;
    // Ignored, as it may have been from the start, a child's end is lost.
    // SAFETY: sets no handler.
    unsafe { libc::signal(libc::SIGCHLD, libc::SIG_DFL) };
    let (outside, inside) = UnixStream::pair()?;
    let supervisor = std::process::id();
    // SAFETY: no other thread runs, so the child may do all this one may.
    match checked(unsafe { libc::fork() }.into())? {
        0 => {
            drop(outside);
            let Err(why) = become_confined(asked, &inside, signals, supervisor);
            Err(why)
        }
        child => {
            drop(inside);
            let child = child as libc::pid_t;
            // Out of the group of what asked for the program, which stays in
            // it: a signal to that group comes to it once, not again from here.
            // SAFETY: takes integers. Fails for the leader of a session, whose
            // group this can't leave.
            unsafe { libc::setpgid(0, 0) };
            // None if it fails before it is confined, which it says itself.
            let asking = received(&outside)?;
            let served = beside(child, asking.as_ref(), &signals, &children);
            // While `asking` is open: a call it waits on fails once it closes.
            let ended = children.end(child)?;
            match served?.or(ended) {
                Some(status) => Ok(code_of(status)),
                None => Err(io::Error::from_raw_os_error(libc::ECHILD).into()),
            }
        }
    }
}

fn become_confined(
    asked: &Asked,
    inside: &UnixStream,
    signals: Signals,
    supervisor: u32,
) -> Result<Infallible, ConfineError> {
    signaled_with_the_parent(libc::SIGKILL)?;
    if std::os::unix::process::parent_id() != supervisor {
        // It ended first, so no signal comes.
        return Err(io::Error::from_raw_os_error(libc::ESRCH).into());
    }
    let asking = confine(&asked.allowed)?;
    send(inside, &asking)?;
    signals.release()?;
    Err(ConfineError::Program {
        program: asked.program.clone().into(),
        why: Command::new(&asked.program).args(&asked.arguments).exec(),
    })
}

/// Serves `child` until it ends, and returns its status. Asked to stop, serves
/// what it leaves behind too, until its time is up.
fn beside(
    child: libc::pid_t,
    asking: Option<&OwnedFd>,
    signals: &Signals,
    children: &Children,
) -> io::Result<Option<libc::c_int>> {
    // `poll` passes over a negative one.
    let asking_from = asking.map_or(-1, AsRawFd::as_raw_fd);
    let mut stops_by = None;
    let mut status = None;
    loop {
        let [asked, signaled] = ready([asking_from, signals.arriving.as_raw_fd()], stops_by)?;
        if let (true, Some(asking)) = (asked, asking) {
            own_maps::answer(asking.as_fd())?;
        }
        if signaled {
            match signals.next()? {
                Signal {
                    number: ORPHANED, ..
                } => return Ok(status),
                Signal {
                    number: libc::SIGCHLD,
                    ..
                } => status = status.or(ended(child)?),
                // From the terminal, it reached the program too.
                Signal { sent: false, .. } => {}
                Signal { number, .. } => {
                    if status.is_none() {
                        send_signal(child, number)?;
                    }
                    // A hangup may ask a program for something else.
                    if number != libc::SIGHUP {
                        stops_by.get_or_insert_with(|| Instant::now() + TO_STOP);
                    }
                }
            }
        }
        if status.is_some_and(was_stopped) {
            // So were the programs it started, which may be slower.
            stops_by.get_or_insert_with(|| Instant::now() + TO_STOP);
        }
        let done = status.is_some() && (stops_by.is_none() || !children.are_left()?);
        if done || stops_by.is_some_and(|by| by <= Instant::now()) {
            return Ok(status);
        }
    }
}

/// Whether the program with `status` ended for one of [`STOPPING`], or says so
/// the way a shell does.
fn was_stopped(status: libc::c_int) -> bool {
    let signal = if libc::WIFSIGNALED(status) {
        libc::WTERMSIG(status)
    } else {
        libc::WEXITSTATUS(status) - SIGNALED
    };
    STOPPING.contains(&signal)
}

/// What a shell exits with for a program that ended with `status`.
fn code_of(status: libc::c_int) -> ExitCode {
    let code = if libc::WIFSIGNALED(status) {
        SIGNALED + libc::WTERMSIG(status)
    } else {
        libc::WEXITSTATUS(status)
    };
    // Either is at most 255.
    ExitCode::from(code as u8)
}

/// Sends `signal` to `child`, not waited for yet, so its number is its own.
fn send_signal(child: libc::pid_t, signal: libc::c_int) -> io::Result<()> {
    // SAFETY: takes integers only.
    checked(unsafe { libc::kill(child, signal) }.into())?;
    Ok(())
}

/// Waits until one of `sources` can be read, or it is `by`, and says which can.
fn ready<const N: usize>(sources: [RawFd; N], by: Option<Instant>) -> io::Result<[bool; N]> {
    let wait = by.map_or(-1, |by| {
        // Rounded up, so it isn't early.
        by.saturating_duration_since(Instant::now()).as_millis() as libc::c_int + 1
    });
    let mut polled = sources.map(|fd| libc::pollfd {
        fd,
        events: libc::POLLIN,
        revents: 0,
    });
    // SAFETY: `polled` outlives the call, which is told its length.
    match checked(unsafe { libc::poll(polled.as_mut_ptr(), N as libc::nfds_t, wait) }.into()) {
        // Stopped, and started again: none is known to be.
        Err(why) if why.kind() == io::ErrorKind::Interrupted => Ok([false; N]),
        waited => waited.map(|_| polled.map(|source| source.revents & libc::POLLIN != 0)),
    }
}

/// The signals in [`STOPPING`], [`ORPHANED`] and `SIGCHLD`, held back from this
/// process.
struct Signals {
    arriving: OwnedFd,
    before: libc::sigset_t,
}

struct Signal {
    number: libc::c_int,
    /// Whether a process sent it, rather than the kernel.
    sent: bool,
}

impl Signals {
    fn held() -> io::Result<Self> {
        // SAFETY: each call fills or reads sets that outlive it, and the last
        // returns a new descriptor nothing else holds.
        unsafe {
            let mut stopping: libc::sigset_t = zeroed();
            let mut before: libc::sigset_t = zeroed();
            libc::sigemptyset(&raw mut stopping);
            for signal in STOPPING.into_iter().chain([ORPHANED, libc::SIGCHLD]) {
                libc::sigaddset(&raw mut stopping, signal);
            }
            checked(
                libc::sigprocmask(libc::SIG_BLOCK, &raw const stopping, &raw mut before).into(),
            )?;
            let arriving = checked(
                libc::signalfd(
                    -1,
                    &raw const stopping,
                    libc::SFD_CLOEXEC | libc::SFD_NONBLOCK,
                )
                .into(),
            )?;
            Ok(Self {
                arriving: OwnedFd::from_raw_fd(arriving as RawFd),
                before,
            })
        }
    }

    fn release(self) -> io::Result<()> {
        // SAFETY: reads a set that outlives the call.
        checked(
            unsafe {
                libc::sigprocmask(
                    libc::SIG_SETMASK,
                    &raw const self.before,
                    std::ptr::null_mut(),
                )
            }
            .into(),
        )?;
        Ok(())
    }

    /// The signal that arrived.
    fn next(&self) -> io::Result<Signal> {
        // SAFETY: a plain structure, which the read fills or leaves.
        let mut signal: libc::signalfd_siginfo = unsafe { zeroed() };
        // SAFETY: writes at most its size to `signal`.
        let read = unsafe {
            libc::read(
                self.arriving.as_raw_fd(),
                (&raw mut signal).cast(),
                size_of::<libc::signalfd_siginfo>(),
            )
        };
        checked(read as libc::c_long)?;
        Ok(Signal {
            number: signal.ssi_signo as libc::c_int,
            sent: signal.ssi_code <= 0,
        })
    }
}

/// Room for one descriptor's control message, aligned as its header is.
type Control = [u64; 3];
const _: () = assert!(
    // SAFETY: computes a size.
    size_of::<Control>() == unsafe { libc::CMSG_SPACE(size_of::<RawFd>() as u32) } as usize
);

/// Sends `descriptor` through `socket`.
fn send(socket: &UnixStream, descriptor: &OwnedFd) -> io::Result<()> {
    let mut control: Control = [0; 3];
    let mut byte = 0_u8;
    let mut data = one_byte(&mut byte);
    let message = message(&mut data, &mut control);
    // SAFETY: `control` has room for the header and one descriptor, and
    // everything `message` points at outlives the call.
    checked(unsafe {
        let header = libc::CMSG_FIRSTHDR(&raw const message);
        (*header).cmsg_level = libc::SOL_SOCKET;
        (*header).cmsg_type = libc::SCM_RIGHTS;
        (*header).cmsg_len = libc::CMSG_LEN(size_of::<RawFd>() as u32) as _;
        libc::CMSG_DATA(header)
            .cast::<RawFd>()
            .write_unaligned(descriptor.as_raw_fd());
        libc::sendmsg(socket.as_raw_fd(), &raw const message, 0) as libc::c_long
    })?;
    Ok(())
}

/// The descriptor sent through `socket`, or `None` once nothing can be.
fn received(socket: &UnixStream) -> io::Result<Option<OwnedFd>> {
    let mut control: Control = [0; 3];
    let mut byte = 0_u8;
    let mut data = one_byte(&mut byte);
    let mut message = message(&mut data, &mut control);
    // SAFETY: everything `message` points at outlives the call. A header it
    // returns lies in `control`, and holds a new descriptor.
    unsafe {
        checked(
            libc::recvmsg(socket.as_raw_fd(), &raw mut message, libc::MSG_CMSG_CLOEXEC)
                as libc::c_long,
        )?;
        let header = libc::CMSG_FIRSTHDR(&raw const message);
        Ok((!header.is_null()).then(|| {
            OwnedFd::from_raw_fd(libc::CMSG_DATA(header).cast::<RawFd>().read_unaligned())
        }))
    }
}

fn one_byte(byte: &mut u8) -> libc::iovec {
    libc::iovec {
        iov_base: (&raw mut *byte).cast(),
        iov_len: 1,
    }
}

fn message(data: &mut libc::iovec, control: &mut Control) -> libc::msghdr {
    // SAFETY: a plain structure. Zero is no address and no flags.
    let mut message: libc::msghdr = unsafe { zeroed() };
    message.msg_iov = data;
    message.msg_iovlen = 1;
    message.msg_control = control.as_mut_ptr().cast();
    message.msg_controllen = size_of::<Control>() as _;
    message
}
