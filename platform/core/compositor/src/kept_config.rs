//! The last config this desktop took up, kept for the compositor that
//! replaces this one: after a crash, or at the next login.
//!
//! A desktop keeps its config when an edit has a mistake, and so does the
//! compositor that starts next. A mistake is a config that does not parse, or
//! one with a keymap xkb cannot compile. Without a kept config either is
//! fatal, unless the launcher says the config may not load. See
//! `domicile_launch::last_config`.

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
/// start on it. With `or_defaults`, the defaults when it cannot start on
/// either.
///
/// Without either to fall back to, the keymaps are left for startup to
/// compile.
pub fn or_kept(
    read: Result<Written, ConfigError>,
    kept: Option<&Path>,
    or_defaults: bool,
) -> Result<Written, CannotStart> {
    let kept = kept.filter(|kept| kept.exists());
    if kept.is_none() && !or_defaults {
        return Ok(read?);
    }
    read.map_err(CannotStart::from)
        .and_then(with_keymaps)
        .or_else(|err| match kept {
            Some(kept) => {
                tracing::error!(%err, "starting on the last config that worked");
                with_keymaps(Written::load(kept)?)
            }
            None => Err(err),
        })
        .or_else(|err| {
            if or_defaults {
                tracing::error!(%err, "starting on the defaults");
                Ok(Written::default())
            } else {
                Err(err)
            }
        })
}

/// `written`, if its keymaps compile.
fn with_keymaps(written: Written) -> Result<Written, CannotStart> {
    knows_its_keymaps(&written)?;
    Ok(written)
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
