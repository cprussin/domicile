//! The last config this desktop took up, kept for the compositor that
//! replaces this one after a crash.
//!
//! A desktop keeps its config when an edit has a mistake, and so does the
//! compositor started after a crash. A mistake is a config that does not
//! parse, or one with a keymap xkb cannot compile. A desktop's first
//! compositor has no kept config, so there either is fatal.

use std::path::Path;

use domicile_config::{ConfigError, Written};

use crate::keymap::{compiled_keymap, UnknownLayout};

/// Why a config cannot start a desktop.
#[derive(Debug, thiserror::Error)]
pub enum CannotStart {
    #[error(transparent)]
    Config(#[from] ConfigError),
    #[error(transparent)]
    Keymap(#[from] UnknownLayout),
}

/// The config that was `read`, or the one at `kept` when a desktop cannot
/// start on it.
///
/// Without a kept config, the keymaps are left for startup to compile.
pub fn or_kept(
    read: Result<Written, ConfigError>,
    kept: Option<&Path>,
) -> Result<Written, CannotStart> {
    match kept.filter(|kept| kept.exists()) {
        Some(kept) => read
            .map_err(CannotStart::from)
            .and_then(|written| {
                knows_its_keymaps(&written)?;
                Ok(written)
            })
            .or_else(|err| {
                tracing::error!(%err, "starting on the last config that worked");
                Ok(Written::load(kept)?)
            }),
        None => Ok(read?),
    }
}

/// Writes `written` to `path`, unless it has a keymap that does not compile.
/// The desktop refuses that keymap on a reload, and could not start on it.
pub fn keep_if_it_types(path: &Path, written: &Written) {
    if knows_its_keymaps(written).is_ok() {
        keep(path, written);
    }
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

fn knows_its_keymaps(written: &Written) -> Result<(), UnknownLayout> {
    written
        .config()
        .input
        .keyboard
        .keymaps()
        .iter()
        .try_for_each(|keymap| compiled_keymap(keymap).map(drop))
}
