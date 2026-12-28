//! Locates the pins of shell packages, in Domicile's state directory
//! ([`domicile_xdg::base_dirs::domicile_state`]).
//!
//! The shell builder writes them. They are state rather than cache, so
//! clearing the cache never changes the version of a shell that runs.

use std::path::{Path, PathBuf};

use domicile_xdg::base_dirs::domicile_state;
use serde::Deserialize;

/// The directory of pins, which the shell builder takes as `--pins`.
const PINS: &str = "shells";

/// Returns the directory of the user's pins, or `None` when neither `HOME`
/// nor `XDG_STATE_HOME` is set.
pub fn pins_directory(env: &dyn Fn(&str) -> Option<String>) -> Option<PathBuf> {
    domicile_state(env).map(|directory| directory.join(PINS))
}

#[derive(Deserialize)]
struct Pin {
    spec: String,
}

/// The shells pinned in `pins`, as they were asked for, in order. For
/// completion: a pin that does not read is left out, and the builder reports
/// it.
pub fn pinned(pins: &Path) -> Vec<String> {
    let mut specs: Vec<String> = std::fs::read_dir(pins)
        .into_iter()
        .flatten()
        .filter_map(|entry| std::fs::read_to_string(entry.ok()?.path()).ok())
        .filter_map(|text| serde_json::from_str::<Pin>(&text).ok())
        .map(|pin| pin.spec)
        .collect();
    specs.sort();
    specs
}
