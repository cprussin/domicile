//! The clipboard and drag transfers running now, each on a thread of its own:
//! a client that stops reading or writing would block the Wayland thread.

use std::io;
use std::sync::Arc;
use std::thread;

/// How many run at once. A working client's takes milliseconds, so more means
/// clients that aren't taking what they asked for.
const MOST: usize = 64;

/// Counts the running transfers.
#[derive(Default)]
pub struct Transfers {
    /// Each running transfer holds a clone.
    running: Arc<()>,
}

/// Why a transfer didn't start.
#[derive(Debug, thiserror::Error)]
pub enum NotStarted {
    #[error("{MOST} clipboard and drag transfers are already running")]
    TooMany,
    #[error("no thread to run it on: {0}")]
    NoThread(#[from] io::Error),
}

impl Transfers {
    /// Runs `transfer` on a thread. One that doesn't start is dropped, which
    /// closes its pipe, so the client reads an end of file.
    pub fn start(&self, transfer: impl FnOnce() + Send + 'static) -> Result<(), NotStarted> {
        if Arc::strong_count(&self.running) > MOST {
            return Err(NotStarted::TooMany);
        }
        let running = Arc::clone(&self.running);
        thread::Builder::new()
            .name("clipboard".to_string())
            .spawn(move || {
                let _running = running;
                transfer();
            })?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    use std::sync::mpsc;

    #[test]
    fn a_transfer_past_the_most_is_refused_until_one_ends() {
        let transfers = Transfers::default();
        let (finish, finished) = mpsc::channel::<()>();
        let finished = Arc::new(std::sync::Mutex::new(finished));
        for _ in 0..MOST {
            let finished = Arc::clone(&finished);
            transfers
                .start(move || {
                    // Ends once `finish` is dropped.
                    let _ = finished.lock().expect("nothing panics").recv();
                })
                .expect("it starts");
        }

        let refused = transfers.start(|| unreachable!("it was refused"));
        assert!(matches!(refused, Err(NotStarted::TooMany)), "{refused:?}");

        drop(finish);
        while Arc::strong_count(&transfers.running) > 1 {
            thread::yield_now();
        }
        transfers.start(|| {}).expect("there is room again");
    }
}
