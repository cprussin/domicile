//! Whether a login opens setup, which walks a new person through the desktop.
//!
//! It opens at a computer's first login to Domicile, and at each after until
//! the person finishes or skips it, which removes the file that says it is
//! pending (`domicile_xdg::base_dirs::setup_pending`). See
//! `docs/SETTINGS.md#setup`.

use std::path::Path;

use domicile_config::is_module;
use domicile_xdg::whole_file;

use crate::config_path::ConfigFile;

/// A desktop starting, as far as setup cares.
pub struct Login<'a> {
    pub config: &'a ConfigFile,
    /// Whether the command line named the shell, so someone set it up by hand.
    pub names_shell: bool,
    /// The engine's platform. Only `drm` is a login: a nested or headless
    /// desktop is someone's who knows what they are doing.
    pub platform: &'a str,
    /// Whether a desktop has run here before, so has a profile.
    pub ran_before: bool,
    /// The file that says setup is pending.
    pub pending: &'a Path,
}

/// Whether `login` opens setup, having recorded that it is pending if this is
/// the first.
pub fn opens_setup(login: &Login) -> std::io::Result<bool> {
    let first = !login.ran_before && matches!(login.config, ConfigFile::Absent(_));
    if login.platform != "drm" || login.names_shell || !saves(login.config) {
        Ok(false)
    } else if first {
        whole_file::write(login.pending, b"")?;
        Ok(true)
    } else {
        login.pending.try_exists()
    }
}

/// Whether setup can save to `config`: one Settings creates or created, not a
/// module or a file in the Nix store.
fn saves(config: &ConfigFile) -> bool {
    match config {
        ConfigFile::Absent(_) => true,
        ConfigFile::Found(path) => {
            !is_module(path)
                && std::fs::metadata(path).is_ok_and(|file| !file.permissions().readonly())
        }
        ConfigFile::Named(_) | ConfigFile::Several(_) | ConfigFile::Nowhere => false,
    }
}
