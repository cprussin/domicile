//! Locates the pins of shell packages, in Domicile's state directory
//! ([`domicile_xdg::base_dirs::domicile_state`]).
//!
//! The shell builder writes them. They are state rather than cache, so
//! clearing the cache never changes the version of a shell that runs.

use std::path::PathBuf;

use domicile_xdg::base_dirs::domicile_state;

/// The directory of pins, which the shell builder takes as `--pins`.
const PINS: &str = "shells";

/// Returns the directory of the user's pins, or `None` when neither `HOME`
/// nor `XDG_STATE_HOME` is set.
pub fn pins_directory(env: &dyn Fn(&str) -> Option<String>) -> Option<PathBuf> {
    domicile_state(env).map(|directory| directory.join(PINS))
}
