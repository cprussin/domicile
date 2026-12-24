//! Types on the keyboard the computer was set up with, where the config sets
//! no layout. See `docs/SHELL-CONFIG.md#keyboard`.

use std::thread;

use domicile_config::SystemKeyboard;
use domicile_host::system_keyboard::system_keyboard;
use tracing::{debug, info, warn};

use crate::DomicileCompositor;

/// Reads the computer's keyboard on a thread and sends it to `tell`, if it
/// has one: localed starts when asked, which would hold up the desktop.
pub fn read(tell: impl FnOnce(SystemKeyboard) + Send + 'static) {
    thread::spawn(move || match system_keyboard() {
        Ok(Some(keyboard)) => tell(keyboard),
        Ok(None) => debug!("this computer has no keyboard layout set"),
        Err(why) => warn!(
            %why,
            "could not read the computer's keyboard layout from systemd-localed; a config that \
             sets none types on `us`"
        ),
    });
}

impl DomicileCompositor {
    /// Take up the computer's keyboard, locked or not: a passphrase is typed
    /// on it at the login screen, so it is here too.
    pub fn take_up_the_system_keyboard(&mut self, keyboard: SystemKeyboard) {
        let was = self.config.current().input.keyboard.clone();
        self.config.set_system_keyboard(keyboard);
        let now = self.config.current().input.keyboard.clone();
        if now == was {
            debug!("the computer's keyboard layout changes nothing");
        } else {
            info!(
                layout = now.xkb_layout,
                variant = now.xkb_variant,
                "typing on the computer's keyboard layout"
            );
            self.take_up_the_keymaps(&now);
            self.rebind_the_keys();
            self.start_on_the_files_keymaps();
        }
    }
}
