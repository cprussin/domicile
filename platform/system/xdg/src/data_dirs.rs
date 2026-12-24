//! The XDG data directories, where icons and cursor themes are installed.

use std::path::PathBuf;

use crate::base_dirs::{home, search_path, BaseDir};

/// The spec's default for an unset or empty `XDG_DATA_DIRS`.
const DEFAULT_DATA_DIRS: &str = "/usr/local/share:/usr/share";

/// The XDG data directories, highest priority first: the data home, then
/// `XDG_DATA_DIRS`, from the environment `env` gives. Without a data home,
/// it is left out.
pub fn data_dirs(env: &dyn Fn(&str) -> Option<String>) -> Vec<PathBuf> {
    home(BaseDir::Data, env)
        .into_iter()
        .chain(search_path("XDG_DATA_DIRS", DEFAULT_DATA_DIRS, env))
        .collect()
}

/// Where cursor themes are installed, highest priority first: `icons` under
/// the data home, `~/.icons`, then `icons` under each of `XDG_DATA_DIRS`. The
/// engine draws the pointer from these.
pub fn cursor_dirs(env: &dyn Fn(&str) -> Option<String>) -> Vec<PathBuf> {
    let icons = |dir: PathBuf| dir.join("icons");
    let user_home = env("HOME")
        .map(PathBuf::from)
        .filter(|home| home.is_absolute());
    home(BaseDir::Data, env)
        .map(icons)
        .into_iter()
        .chain(user_home.map(|home| home.join(".icons")))
        .chain(
            search_path("XDG_DATA_DIRS", DEFAULT_DATA_DIRS, env)
                .into_iter()
                .map(icons),
        )
        .collect()
}
