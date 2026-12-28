//! Looking at what may be on a drive that no longer answers, such as a server's
//! once the network is gone: looking there can take forever.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::mpsc::channel;
use std::sync::{LazyLock, Mutex};
use std::thread::spawn;
use std::time::Duration;

/// The paths still being looked at. Each has a thread until its drive answers,
/// so none gets another.
static STUCK: LazyLock<Mutex<BTreeSet<PathBuf>>> = LazyLock::new(Mutex::default);

/// How long to wait for a drive.
pub struct Patience(Duration);

impl Default for Patience {
    fn default() -> Self {
        Self(Duration::from_millis(500))
    }
}

impl Patience {
    /// What `look` finds at `path`, or `None` when that takes too long. Each
    /// time it does, the next wait is half as long.
    pub fn look<Found: Send + 'static>(
        &mut self,
        path: &Path,
        look: impl FnOnce(&Path) -> Found + Send + 'static,
    ) -> Option<Found> {
        let stuck = || STUCK.lock().expect("no thread panics holding it");
        if stuck().contains(path) {
            return None;
        }
        let (tell, told) = channel();
        let theirs = path.to_path_buf();
        spawn(move || {
            // Unheard when it took too long.
            tell.send(look(&theirs)).ok();
            stuck().remove(&theirs);
        });
        told.recv_timeout(self.0).ok().or_else(|| {
            // Told before it is held here, or taken out after it is put in.
            let mut stuck = stuck();
            told.try_recv().ok().or_else(|| {
                stuck.insert(path.to_path_buf());
                self.0 /= 2;
                None
            })
        })
    }
}

#[cfg(test)]
mod tests {
    use std::time::Instant;

    use super::*;

    #[test]
    fn a_drive_that_answers_is_heard_and_one_that_does_not_is_left() {
        let mut patience = Patience(Duration::from_millis(50));
        let quick = Path::new("/quick");
        let slow = Path::new("/slow");
        assert_eq!(patience.look(quick, |_| 1), Some(1));

        let (answer, answered) = channel::<()>();
        let stuck = move |_: &Path| {
            answered.recv().ok();
            2
        };
        assert_eq!(patience.look(slow, stuck), None);
        assert_eq!(patience.0, Duration::from_millis(25));
        // Not looked at again while the first look goes on.
        assert_eq!(patience.look(slow, |_| 3), None);
        assert_eq!(patience.look(quick, |_| 4), Some(4));

        answer.send(()).expect("still looking");
        let start = Instant::now();
        while patience.look(slow, |_| 5).is_none() {
            assert!(start.elapsed() < Duration::from_secs(10), "still stuck");
        }
    }
}
