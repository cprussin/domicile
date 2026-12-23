//! Which window the user's keyboard is in, for `domicile key|type --window`,
//! which types once the shell has given the window the keyboard.

use std::sync::{Condvar, Mutex};
use std::time::Duration;

use domicile_host::AppId;

/// The window the user's keyboard is in, or `None` for the chrome. The Wayland
/// thread says each move; connection threads wait on them.
#[derive(Debug, Default)]
pub struct KeyboardPlace {
    window: Mutex<Option<AppId>>,
    moved: Condvar,
}

impl KeyboardPlace {
    /// The user's keyboard went to `window`.
    pub fn moved_to(&self, window: Option<AppId>) {
        *self.window.lock().unwrap() = window;
        self.moved.notify_all();
    }

    /// Waits up to `within` for the keyboard to be in `window`, and returns
    /// whether it is.
    pub fn reaches(&self, window: &str, within: Duration) -> bool {
        let (at, _) = self
            .moved
            .wait_timeout_while(self.window.lock().unwrap(), within, |at| {
                at.as_deref() != Some(window)
            })
            .unwrap();
        at.as_deref() == Some(window)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_window_the_keyboard_is_in_needs_no_wait() {
        let place = KeyboardPlace::default();
        place.moved_to(Some("app-1".to_string()));

        assert!(place.reaches("app-1", Duration::ZERO));
    }

    #[test]
    fn a_window_the_keyboard_never_reaches_ends_the_wait() {
        let place = KeyboardPlace::default();
        place.moved_to(Some("app-1".to_string()));

        assert!(!place.reaches("app-2", Duration::ZERO));
    }
}
