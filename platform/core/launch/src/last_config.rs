//! The last config a desktop took up, for a login whose config has a mistake.
//!
//! The compositor writes it, and starts on it as it does after a crash (see
//! `domicile_compositor::kept_config`). Without one, it starts on the
//! defaults: a desktop you can fix the config from beats none.
//!
//! Only for the usual config. One named with `--config` is refused, as
//! someone at a terminal sees why.

use std::path::{Path, PathBuf};

use domicile_config::Written;
use domicile_xdg::base_dirs::domicile_state;

const LAST_CONFIG: &str = "last-config.json";

/// Where the last config is kept, or `None` when neither `HOME` nor
/// `XDG_STATE_HOME` is set.
pub fn last_config(env: &dyn Fn(&str) -> Option<String>) -> Option<PathBuf> {
    domicile_state(env).map(|directory| directory.join(LAST_CONFIG))
}

/// Why the compositor that came up runs on `last` instead of `config`, or
/// `None` when it runs on `config`.
pub fn passed_over(config: &Path, last: &Path) -> Option<String> {
    match (Written::load(config), Written::load(last)) {
        (Err(why), _) => Some(why.to_string()),
        // The compositor keeps the config it runs on, and refuses one that
        // loads only for its layout.
        (Ok(config), Ok(last)) if config.to_json() != last.to_json() => {
            Some("No such keyboard layout.".to_string())
        }
        _ => None,
    }
}
