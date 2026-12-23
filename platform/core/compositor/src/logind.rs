//! Locks the desktop before the machine sleeps, and when logind locks the
//! session (`loginctl lock-session`). See `docs/LOCK.md#sleep-and-logind`.
//!
//! A thread listens on the system bus and sends what it hears to the event
//! loop, where the lock lives.

use std::collections::HashSet;
use std::io::ErrorKind;
use std::os::fd::OwnedFd;
use std::thread;
use std::time::Duration;

use smithay::reexports::calloop::timer::{TimeoutAction, Timer};
use tracing::debug;
use zbus::connection::Builder;
use zbus::export::ordered_stream::OrderedStreamExt;
use zbus::proxy::CacheProperties;
use zbus::OwnedObjectPath;
use zbus::{fdo, proxy, Connection, Proxy};

use crate::lock::LOCK_SCREEN_DRAWS_WITHIN;
use crate::{CalloopData, DomicileCompositor};

const LOGIND: &str = "org.freedesktop.login1";
const MANAGER: &str = "/org/freedesktop/login1";
const MANAGER_INTERFACE: &str = "org.freedesktop.login1.Manager";
const SESSION_INTERFACE: &str = "org.freedesktop.login1.Session";

/// How long logind has to answer. One that is stuck would otherwise leave the
/// desktop not locking before sleep, and nothing in the log.
const ANSWER_WITHIN: Duration = Duration::from_secs(10);

/// The wait before listening again, doubled after each failure up to
/// [`LONGEST_WAIT`].
const FIRST_WAIT: Duration = Duration::from_secs(1);
const LONGEST_WAIT: Duration = Duration::from_secs(60);

/// What the thread heard from logind.
#[derive(Debug)]
pub enum Logind {
    /// A delay inhibitor on sleep. Sleep waits until it is closed.
    Holding(OwnedFd),
    /// `PrepareForSleep(true)`: the machine is about to sleep.
    Sleeping,
    /// The session's `Lock` signal.
    AskedToLock,
}

/// Listen to logind on a thread, sending what it hears to `tell`.
///
/// Listens again when logind or the bus fails, for as long as the desktop
/// runs: one failure must not leave every later sleep unlocked. Each new
/// failure is logged once.
pub fn listen(tell: impl Fn(Logind) + Send + Clone + 'static) {
    thread::spawn(move || {
        let mut wait = FIRST_WAIT;
        let mut said = Said::default();
        loop {
            let Stopped { why, held } = listen_on(&tell, tell.clone(), &mut said);
            if held {
                wait = FIRST_WAIT;
                said = Said::default();
            }
            said.once(
                "this desktop does not hear logind, so it does not lock before the machine \
                 sleeps until logind answers",
                &why,
            );
            thread::sleep(wait);
            wait = (wait * 2).min(LONGEST_WAIT);
        }
    });
}

/// The failures logged since logind was last heard.
#[derive(Default)]
struct Said(HashSet<String>);

impl Said {
    /// Logs `what` and `why`, unless they were.
    fn once(&mut self, what: &'static str, why: &zbus::Error) {
        if self.0.insert(format!("{what}: {why}")) {
            tracing::error!(%why, "{what}");
        }
    }
}

impl DomicileCompositor {
    /// Act on what [`listen`] heard.
    pub fn heard_from_logind(&mut self, heard: Logind) {
        match heard {
            Logind::Holding(inhibitor) => {
                debug!("holding off sleep until this desktop locks");
                self.locking.sleep_inhibitor = Some(inhibitor);
            }
            Logind::Sleeping => {
                self.shut_the_desk("the machine is going to sleep, so this desktop locks");
                // Only this sleep's inhibitor: one taken on waking within the
                // wait is for the next sleep.
                let mut held = self.locking.sleep_inhibitor.take();
                self.loop_handle
                    .insert_source(
                        Timer::from_duration(LOCK_SCREEN_DRAWS_WITHIN),
                        move |_, _, _: &mut CalloopData| {
                            debug!("this desktop is locked; the machine can sleep");
                            drop(held.take());
                            TimeoutAction::Drop
                        },
                    )
                    .expect("a timer joins the event loop");
            }
            Logind::AskedToLock => self.shut_the_desk("logind asked for this desktop to be locked"),
        }
    }
}

/// Why [`listen_on`] stopped, and whether it held off a sleep before.
struct Stopped {
    why: zbus::Error,
    held: bool,
}

/// Listen on the system bus until something fails.
fn listen_on(
    tell: impl Fn(Logind),
    tell_of_locks: impl Fn(Logind) + Send + 'static,
    said: &mut Said,
) -> Stopped {
    let mut held = false;
    let bus = zbus::block_on(Builder::system().method_timeout(ANSWER_WITHIN).build());
    let why = match bus {
        Err(why) => why,
        Ok(bus) => {
            let heard = hear_sleeps(
                &bus,
                |logind| {
                    held |= matches!(logind, Logind::Holding(_));
                    tell(logind);
                },
                tell_of_locks,
                said,
            );
            // Ends the thread listening for locks, whose stream holds the bus.
            // An error is a bus already gone.
            let _ = zbus::block_on(bus.close());
            match heard {
                Ok(()) => zbus::Error::Failure("the system bus closed".into()),
                Err(why) => why,
            }
        }
    };
    Stopped { why, held }
}

/// Subscribes before taking the first inhibitor, so no sleep goes unheard
/// once one is held.
fn hear_sleeps(
    bus: &Connection,
    mut tell: impl FnMut(Logind),
    tell_of_locks: impl Fn(Logind) + Send + 'static,
    said: &mut Said,
) -> zbus::Result<()> {
    let manager = proxy_to(bus, MANAGER, MANAGER_INTERFACE)?;
    let mut sleeps = zbus::block_on(manager.receive_signal("PrepareForSleep"))?;
    if let Err(why) = listen_for_locks(bus, &manager, tell_of_locks) {
        if unanswered(&why) {
            return Err(why);
        }
        said.once(
            "this desktop does not hear its logind session, so `loginctl lock-session` does not \
             lock it",
            &why,
        );
    }
    tell(Logind::Holding(inhibit(&manager)?));
    for signal in std::iter::from_fn(|| zbus::block_on(sleeps.next())) {
        let starting: bool = signal.body().deserialize()?;
        tell(if starting {
            Logind::Sleeping
        } else {
            Logind::Holding(inhibit(&manager)?)
        });
    }
    Ok(())
}

/// Whether a call failed because no logind answered it, so one that is asked
/// again may.
fn unanswered(why: &zbus::Error) -> bool {
    match why {
        zbus::Error::InputOutput(io) => io.kind() == ErrorKind::TimedOut,
        zbus::Error::FDO(why) => matches!(
            **why,
            fdo::Error::ServiceUnknown(_)
                | fdo::Error::NameHasNoOwner(_)
                | fdo::Error::NoReply(_)
                | fdo::Error::TimedOut(_)
        ),
        _ => false,
    }
}

/// Listen for the session's `Lock` signal on a thread of its own.
///
/// Fails for a compositor in no session, such as one started over ssh, which
/// still locks before sleep.
fn listen_for_locks(
    bus: &Connection,
    manager: &Proxy<'static>,
    tell: impl Fn(Logind) + Send + 'static,
) -> zbus::Result<()> {
    let session: OwnedObjectPath =
        zbus::block_on(manager.call("GetSessionByPID", &std::process::id()))?;
    let mut locks = zbus::block_on(
        proxy_to(bus, session.into_inner(), SESSION_INTERFACE)?.receive_signal("Lock"),
    )?;
    thread::spawn(move || {
        for _ in std::iter::from_fn(|| zbus::block_on(locks.next())) {
            tell(Logind::AskedToLock);
        }
    });
    Ok(())
}

/// Ask logind to delay sleep until the returned descriptor is closed.
fn inhibit(manager: &Proxy<'static>) -> zbus::Result<OwnedFd> {
    let inhibitor: zbus::OwnedFd = zbus::block_on(manager.call(
        "Inhibit",
        &(
            "sleep",
            "Domicile",
            "Locks the desktop before the machine sleeps",
            "delay",
        ),
    ))?;
    Ok(inhibitor.into())
}

fn proxy_to<'a>(
    bus: &Connection,
    path: impl TryInto<zbus::ObjectPath<'a>, Error: Into<zbus::Error>>,
    interface: &'static str,
) -> zbus::Result<Proxy<'a>> {
    zbus::block_on(
        proxy::Builder::new(bus)
            .destination(LOGIND)
            .path(path)
            .interface(interface)
            .cache_properties(CacheProperties::No)
            .build(),
    )
}
