//! Which config Settings edits, as config files come and go under a desktop.

use std::path::Path;

use domicile_config::is_module;
use domicile_control::SettingsFiles;

use crate::config_path::ConfigFile;

/// `started`, the files the desktop started with, or with the config that is
/// `there` when theirs is gone: writing theirs would make a second config,
/// which the next login could not choose between.
///
/// The desktop takes up a module only as it starts, so until then one is shown
/// with the settings in use, which the compositor keeps at `kept`.
pub fn settings_files(
    started: &SettingsFiles,
    there: &ConfigFile,
    kept: &Path,
    exists: &dyn Fn(&Path) -> bool,
) -> SettingsFiles {
    let instead = match there {
        ConfigFile::Found(path) => Some(path),
        ConfigFile::Several(paths) => paths.first(),
        ConfigFile::Named(_) | ConfigFile::Absent(_) | ConfigFile::Nowhere => None,
    };
    match (&started.config, instead) {
        (Some(gone), Some(instead)) if !exists(gone) => SettingsFiles {
            config: Some(instead.clone()),
            evaluated: is_module(instead).then(|| kept.to_path_buf()),
            ..started.clone()
        },
        _ => started.clone(),
    }
}
