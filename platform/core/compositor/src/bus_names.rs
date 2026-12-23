//! Takes the desk's well-known names on the session bus, and takes them back
//! after the bus restarts.
//!
//! Several desks can share one session bus: a desk in another desk's window,
//! or a second login session on another tty. A login session takes each name
//! from the desk holding it, and a desk in a window queues behind it. Every
//! desk stays in the queue, so when the holder exits the bus gives the name to
//! the next desk.

use std::ffi::OsStr;
use std::thread;
use std::time::Duration;

use zbus::fdo::RequestNameFlags;

/// Whether this desk is in another session's window, from its own
/// `WAYLAND_DISPLAY`, `host`.
///
/// An empty value counts as unset, as in `domicile_launch::platform`: the desk
/// is on a tty.
pub fn in_a_window(host: Option<&OsStr>) -> bool {
    host.is_some_and(|display| !display.is_empty())
}

/// Takes `name` or queues for it. See the module docs.
pub fn take(connection: &zbus::Connection, name: &str, in_a_window: bool) -> zbus::Result<()> {
    let flags = if in_a_window {
        RequestNameFlags::ALLOW_REPLACEMENT
    } else {
        RequestNameFlags::ALLOW_REPLACEMENT | RequestNameFlags::REPLACE_EXISTING
    };
    zbus::block_on(connection.request_name_with_flags(name, flags)).map(drop)
}

/// The wait before a service tries the bus again, doubled after each failure in
/// a row up to [`LONGEST_WAIT`].
const FIRST_WAIT: Duration = Duration::from_secs(1);
const LONGEST_WAIT: Duration = Duration::from_secs(60);

/// When a service that stopped answering on the session bus tries again. It
/// never gives up: the bus can start late, or restart under a running desk.
pub struct Retry {
    /// What the desk is missing meanwhile, for the log.
    missing: &'static str,
    wait: Duration,
    /// The last failure logged, so one that repeats is logged once.
    said: Option<String>,
}

impl Retry {
    pub fn new(missing: &'static str) -> Retry {
        Retry {
            missing,
            wait: FIRST_WAIT,
            said: None,
        }
    }

    /// The service answers, so its next failure is the first in a row.
    pub fn joined(&mut self) {
        self.wait = FIRST_WAIT;
    }

    /// Logs why the service stopped, `Ok` when the bus closed under it, and
    /// returns how long to wait before it starts again.
    pub fn after(&mut self, stopped: zbus::Result<()>) -> Duration {
        let why = match stopped {
            Ok(()) => {
                self.said = None;
                "the session bus closed".to_string()
            }
            Err(why) => why.to_string(),
        };
        if self.said.as_ref() != Some(&why) {
            tracing::error!(%why, "{} until the session bus answers", self.missing);
            self.said = Some(why);
        }
        let wait = self.wait;
        self.wait = (wait * 2).min(LONGEST_WAIT);
        wait
    }
}

/// Closes its connection when dropped, which ends the threads listening on it.
/// One a service gave up on would otherwise go on hearing the bus.
pub struct Closing(zbus::Connection);

impl Closing {
    pub fn after(connection: &zbus::Connection) -> Closing {
        Closing(connection.clone())
    }
}

impl Drop for Closing {
    fn drop(&mut self) {
        // An error is a bus already gone.
        let _ = zbus::block_on(self.0.clone().close());
    }
}

/// Calls `closed` once `connection` closes, from a thread.
pub fn when_closed(connection: &zbus::Connection, closed: impl FnOnce() + Send + 'static) {
    let connection = connection.clone();
    thread::spawn(move || {
        zbus::block_on(connection.closed());
        closed();
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_desk_with_a_host_display_is_in_a_window() {
        assert!(in_a_window(Some(OsStr::new("wayland-0"))));
    }

    #[test]
    fn a_desk_with_no_host_display_is_on_a_tty() {
        assert!(!in_a_window(None));
        assert!(!in_a_window(Some(OsStr::new(""))));
    }

    fn refused() -> zbus::Result<()> {
        Err(zbus::Error::Failure("refused".into()))
    }

    #[test]
    fn a_service_waits_longer_after_each_failure_up_to_a_minute() {
        let mut retry = Retry::new("nothing works");

        let waits: Vec<u64> = (0..8).map(|_| retry.after(refused()).as_secs()).collect();

        assert_eq!(waits, [1, 2, 4, 8, 16, 32, 60, 60]);
    }

    #[test]
    fn a_service_that_answered_tries_again_soon() {
        let mut retry = Retry::new("nothing works");
        for _ in 0..8 {
            retry.after(refused());
        }

        retry.joined();

        assert_eq!(retry.after(refused()), FIRST_WAIT);
    }
}
