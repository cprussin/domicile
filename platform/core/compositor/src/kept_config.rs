//! The last config this desktop took up, kept for the compositor that
//! replaces this one after a crash.
//!
//! A desktop keeps its config when an edit has a mistake, and so does the
//! compositor started after a crash. A desktop's first compositor has no kept
//! config, so there a config that will not load is fatal.

use std::path::Path;

use domicile_config::{ConfigError, Written};

/// The config that was `read`, or the one at `kept` when it would not load.
pub fn or_kept(
    read: Result<Written, ConfigError>,
    kept: Option<&Path>,
) -> Result<Written, ConfigError> {
    read.or_else(|err| match kept.filter(|kept| kept.exists()) {
        Some(kept) => {
            tracing::error!(%err, "starting on the last config that parsed");
            Written::load(kept)
        }
        None => Err(err),
    })
}

/// Writes `written` to `path`.
///
/// A failed write is logged: the desktop runs on, and the next compositor
/// reads the config alone.
pub fn keep(path: &Path, written: &Written) {
    let staging = path.with_extension("new");
    let kept =
        std::fs::write(&staging, written.to_json()).and_then(|()| std::fs::rename(&staging, path));
    if let Err(err) = kept {
        tracing::error!(%err, path = %path.display(), "the config would not save; a mistake in it will end the desktop if the compositor crashes");
    }
}
