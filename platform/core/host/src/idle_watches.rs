//! The pages watching for the desktop to go idle, each after a time it chose,
//! across every chrome connection. A page watches with
//! `SystemRequest::IdleAfter` or `SystemRequest::IdleBeforeBlanking`; the
//! compositor's clock settles them. See `docs/IDLE.md`.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use crate::fanout::{Listener, Telling};

/// Hears whether the desk is idle, on behalf of one page.
pub(crate) type Hear = Arc<dyn Fn(bool) + Send + Sync>;

/// Asks the compositor's clock to settle the watches again.
type Wake = Arc<dyn Fn() + Send + Sync>;

/// When a watch goes idle.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Mark {
    /// This long after the last input.
    After(Duration),
    /// This long before the screens blank.
    BeforeBlanking(Duration),
}

/// Every page watching. Clones share them, so every connection's
/// [`crate::system::System`] holds a clone of one.
#[derive(Clone)]
pub struct IdleWatches(Arc<Mutex<Watching>>, Wake);

#[derive(Default)]
struct Watching {
    next: u64,
    watches: HashMap<u64, Watch>,
}

struct Watch {
    mark: Mark,
    /// What the page was last told.
    idle: bool,
    hear: Hear,
}

impl IdleWatches {
    /// Watches that call `wake` when a page starts watching, so the clock can
    /// tell it at once if the desk has already been still long enough.
    pub fn new(wake: impl Fn() + Send + Sync + 'static) -> IdleWatches {
        IdleWatches(Arc::default(), Arc::new(wake))
    }

    /// Settles whether the desk has been `still` long enough for each watch.
    /// Returns what tells those that changed, if any did, and how long until
    /// the next is due, or `None` for none.
    ///
    /// `still` is how long since the last input, or `None` while an idle
    /// inhibitor holds the desk awake. `blank_after` is the blank timeout, or
    /// `None` for screens that never blank.
    #[must_use = "the pages hear nothing until the telling runs"]
    pub fn settle(
        &self,
        still: Option<Duration>,
        blank_after: Option<Duration>,
    ) -> (Option<Telling>, Option<Duration>) {
        let mut watching = self.0.lock().unwrap();
        let mut heard: Vec<(Hear, bool)> = Vec::new();
        let mut due: Option<Duration> = None;
        for watch in watching.watches.values_mut() {
            let after = after(watch.mark, blank_after);
            let idle = matches!((still, after), (Some(still), Some(after)) if still >= after);
            if idle != watch.idle {
                watch.idle = idle;
                heard.push((watch.hear.clone(), idle));
            }
            if let (Some(still), Some(after), false) = (still, after, idle) {
                let left = after - still;
                due = Some(due.map_or(left, |due| due.min(left)));
            }
        }
        (telling(heard), due)
    }

    /// Ends every idle spell, for input. Returns what tells the pages, if one
    /// ended: the clock must then come round again for it.
    #[must_use = "the pages hear nothing until it runs"]
    pub fn stirred(&self) -> Option<Telling> {
        let mut watching = self.0.lock().unwrap();
        let heard = watching
            .watches
            .values_mut()
            .filter(|watch| watch.idle)
            .map(|watch| {
                watch.idle = false;
                (watch.hear.clone(), false)
            })
            .collect();
        telling(heard)
    }

    /// Calls `hear` on each change at `mark` until the [`Listener`] drops.
    pub(crate) fn watch(&self, mark: Mark, hear: Hear) -> Listener {
        let mut watching = self.0.lock().unwrap();
        let key = watching.next;
        watching.next += 1;
        watching.watches.insert(
            key,
            Watch {
                mark,
                idle: false,
                hear,
            },
        );
        let watches = self.0.clone();
        Listener::stopping(move || {
            watches.lock().unwrap().watches.remove(&key);
        })
    }

    /// Asks the clock to settle the watches.
    pub(crate) fn wake(&self) {
        (self.1)();
    }
}

/// What tells each of `heard` whether the desk is idle, or `None` for none.
fn telling(heard: Vec<(Hear, bool)>) -> Option<Telling> {
    if heard.is_empty() {
        return None;
    }
    Some(Box::new(move || {
        for (hear, idle) in heard {
            hear(idle);
        }
    }))
}

/// How long after the last input `mark` falls, or `None` for never: before
/// screens that never blank, or that blank sooner.
fn after(mark: Mark, blank_after: Option<Duration>) -> Option<Duration> {
    match mark {
        Mark::After(after) => Some(after),
        Mark::BeforeBlanking(before) => blank_after
            .and_then(|blank_after| blank_after.checked_sub(before))
            .filter(|after| !after.is_zero()),
    }
}
