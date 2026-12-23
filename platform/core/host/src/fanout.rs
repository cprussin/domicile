//! Something every listening page hears, across every chrome connection: the
//! shell commands ([`crate::shell_commands`]), the lock's refusals
//! ([`crate::unlock_refusals`]) and clients' window requests
//! ([`crate::window_requests`]). [`crate::idle_watches`] shares its
//! [`Listener`].

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

/// Hears one item, on behalf of one page.
pub(crate) type Hear<T> = Arc<dyn Fn(&T) + Send + Sync>;

/// Tells the pages listening of a change already made. Run it on a thread that
/// may wait: each page is told under its connection's lock, over its socket.
pub type Telling = Box<dyn FnOnce() + Send>;

/// Every page listening. Clones share the listeners, so every connection's
/// [`crate::system::System`] holds a clone of one.
pub struct Fanout<T: ?Sized>(Arc<Mutex<Listeners<T>>>);

struct Listeners<T: ?Sized> {
    next: u64,
    hearing: HashMap<u64, Hear<T>>,
}

/// One page listening. Dropping it stops it.
pub(crate) struct Listener {
    stop: Option<Box<dyn FnOnce() + Send>>,
}

impl Listener {
    /// A listener that calls `stop` when it drops.
    pub(crate) fn stopping(stop: impl FnOnce() + Send + 'static) -> Listener {
        Listener {
            stop: Some(Box::new(stop)),
        }
    }
}

impl<T: ?Sized + 'static> Fanout<T> {
    /// Calls `hear` with every item sent until the [`Listener`] drops.
    pub(crate) fn listen(&self, hear: Hear<T>) -> Listener {
        let mut listeners = self.0.lock().unwrap();
        let key = listeners.next;
        listeners.next += 1;
        listeners.hearing.insert(key, hear);
        let fanout = self.clone();
        Listener::stopping(move || {
            fanout.0.lock().unwrap().hearing.remove(&key);
        })
    }

    /// Sends `item` to every listener, and returns how many there were.
    ///
    /// Each is called outside the lock, since hearing takes its connection's
    /// lock, which a page starting to listen holds while it takes this one.
    pub fn send(&self, item: &T) -> usize {
        let hearing = self.hearing();
        for hear in &hearing {
            hear(item);
        }
        hearing.len()
    }

    /// [`Fanout::send`] to the pages listening now, once it is run.
    #[must_use = "the pages hear nothing until it runs"]
    pub fn telling(&self, item: T) -> Telling
    where
        T: Sized + Send,
    {
        let hearing = self.hearing();
        Box::new(move || {
            for hear in hearing {
                hear(&item);
            }
        })
    }

    fn hearing(&self) -> Vec<Hear<T>> {
        self.0.lock().unwrap().hearing.values().cloned().collect()
    }
}

impl<T: ?Sized> Clone for Fanout<T> {
    fn clone(&self) -> Self {
        Fanout(Arc::clone(&self.0))
    }
}

impl<T: ?Sized> Default for Fanout<T> {
    fn default() -> Self {
        Fanout(Arc::new(Mutex::new(Listeners {
            next: 0,
            hearing: HashMap::new(),
        })))
    }
}

impl Drop for Listener {
    fn drop(&mut self) {
        if let Some(stop) = self.stop.take() {
            stop();
        }
    }
}
