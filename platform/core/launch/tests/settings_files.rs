//! Which config Settings edits, as config files come and go under a desktop.

use std::path::{Path, PathBuf};

use domicile_control::SettingsFiles;
use domicile_launch::config_path::ConfigFile;
use domicile_launch::settings_files::settings_files;

const DIRECTORY: &str = "/home/me/.config/domicile";
const JSON: &str = "/home/me/.config/domicile/domicile.json";
const MODULE: &str = "/home/me/.config/domicile/domicile.tsx";
const KEPT: &str = "/home/me/.local/state/domicile/last-config.json";

/// What Settings edits on a desktop started with `started`, with `there` in
/// the config directory.
fn edited(started: &str, there: ConfigFile) -> (Option<PathBuf>, Option<PathBuf>) {
    let on_disk = match &there {
        ConfigFile::Found(path) => vec![path.clone()],
        ConfigFile::Several(paths) => paths.clone(),
        _ => Vec::new(),
    };
    let started = SettingsFiles {
        config: Some(PathBuf::from(started)),
        ..SettingsFiles::default()
    };
    let files = settings_files(&started, &there, Path::new(KEPT), &|path| {
        on_disk.iter().any(|there| there == path)
    });
    (files.config, files.evaluated)
}

fn several() -> ConfigFile {
    ConfigFile::Several(vec![PathBuf::from(MODULE), PathBuf::from(JSON)])
}

#[test]
fn a_module_that_took_the_json_s_place_is_shown_with_the_settings_in_use() {
    assert_eq!(
        edited(JSON, ConfigFile::Found(PathBuf::from(MODULE))),
        (Some(PathBuf::from(MODULE)), Some(PathBuf::from(KEPT)))
    );
}

#[test]
fn a_json_that_took_the_module_s_place_is_edited() {
    assert_eq!(
        edited(MODULE, ConfigFile::Found(PathBuf::from(JSON))),
        (Some(PathBuf::from(JSON)), None)
    );
}

#[test]
fn the_config_the_desktop_started_with_is_kept_while_it_is_there() {
    assert_eq!(edited(JSON, several()), (Some(PathBuf::from(JSON)), None));
}

#[test]
fn a_config_with_none_in_its_place_is_created_again() {
    assert_eq!(
        edited(JSON, ConfigFile::Absent(PathBuf::from(DIRECTORY))),
        (Some(PathBuf::from(JSON)), None)
    );
}
