//! The Electron apps installed on the computer, and which of them run on the
//! desktop's engine: every one but those the engine is known not to run and
//! those the config's `electron.except` names. See "Running an app" in
//! `docs/architecture/ELECTRON-APPS.md`.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use domicile_config::ElectronConfig;
use domicile_control::electron_apps::InstalledElectronApp;
use domicile_xdg::base_dirs::{home, process_env, BaseDir};
use domicile_xdg::data_dirs::data_dirs;
use domicile_xdg::desktop_entry::{application_dirs, installed, without_folder, DesktopEntry};

use crate::electron_app::{installed_app, package_name};
use crate::environment::process_env as own_env;

/// Apps the engine can't run, by their `package.json` name. They start on
/// their own Electron, as opening none is no better than that. Take one out
/// once it opens, and its line in `docs/use/ELECTRON-APPS.md`.
const CANT_RUN: [&str; 19] = [
    "@notesnook/desktop",
    "@standardnotes/inner-desktop",
    "Buttercup",
    "arduino-ide",
    "beekeeper-studio",
    "dbgate",
    "deltachat-desktop",
    "ferdium",
    "insomnia",
    "kando",
    "logseq-og",
    "nuclear",
    "obsidian",
    // ChatGPT's.
    "openai-codex-electron",
    "paperlib",
    "pulsar",
    "sleek",
    "tutanota-desktop",
    "uhk-agent",
];

/// Every Electron app with an entry in `application_dirs`, highest priority
/// first, sorted by name.
///
/// Leaves out an entry in `data_home`, the data home's `applications`, as no
/// copy of it can run it on the engine, and one whose `Exec` starts something
/// that isn't the app's, such as `flatpak` or `env`. A program named without
/// a path is found on `path_dirs`.
pub fn installed_electron_apps(
    application_dirs: &[PathBuf],
    data_home: Option<&Path>,
    path_dirs: &[PathBuf],
) -> Vec<InstalledElectronApp> {
    let mut entries: BTreeMap<PathBuf, Vec<DesktopEntry>> = BTreeMap::new();
    for entry in installed(application_dirs) {
        if data_home.is_some_and(|home| home.join(&entry.id).is_file()) {
            continue;
        }
        if let Some(app) = program(&entry, path_dirs).and_then(|at| installed_app(&at)) {
            entries.entry(app).or_default().push(entry);
        }
    }
    let mut apps: Vec<InstalledElectronApp> = entries
        .into_iter()
        .map(|(app, entries)| one_app(&app, entries))
        .collect();
    apps.sort_by_key(|app| app.name.to_lowercase());
    apps
}

/// The app in `app`, a directory [`installed_app`] gave, whose entries are
/// `entries`.
fn one_app(app: &Path, mut entries: Vec<DesktopEntry>) -> InstalledElectronApp {
    entries.sort_by_key(|entry| entry.no_display);
    let first = entries.first().expect("an app is found by an entry");
    InstalledElectronApp {
        name: first.name.clone(),
        can_run: !package_name(app).is_ok_and(|name| CANT_RUN.contains(&name.as_str())),
        ids: entries.iter().map(|entry| entry.id.clone()).collect(),
    }
}

/// The program `entry` starts, or `None` if it has none outside a terminal or
/// it isn't there.
fn program(entry: &DesktopEntry, path_dirs: &[PathBuf]) -> Option<PathBuf> {
    let argv = entry.command(None)?;
    let program = without_folder(&argv).first()?;
    if program.contains('/') {
        Some(PathBuf::from(program))
    } else {
        path_dirs
            .iter()
            .map(|dir| dir.join(program))
            .find(|candidate| candidate.is_file())
    }
}

/// The desktop file ids that run on the engine: those of `found` that can and
/// that `config` doesn't except, and those it lists. Naming one of an app's
/// ids, with or without `.desktop`, names the whole app.
pub fn on_the_engine(found: &[InstalledElectronApp], config: &ElectronConfig) -> Vec<String> {
    let names = |named: &[String], app: &InstalledElectronApp| {
        named.iter().any(|id| app.ids.contains(&with_suffix(id)))
    };
    let of_found = found
        .iter()
        .filter(|app| names(&config.apps, app) || (app.can_run && !names(&config.except, app)))
        .flat_map(|app| app.ids.clone());
    let not_found = config
        .apps
        .iter()
        .map(|id| with_suffix(id))
        .filter(|id| !found.iter().any(|app| app.ids.contains(id)));
    of_found.chain(not_found).collect()
}

/// `id` as a desktop file id, which ends in `.desktop`.
fn with_suffix(id: &str) -> String {
    if id.ends_with(".desktop") {
        id.to_string()
    } else {
        format!("{id}.desktop")
    }
}

/// Every Electron app this process's data directories and `PATH` hold: as the
/// desktop was started, without the entries it writes.
pub fn of_this_process() -> Vec<InstalledElectronApp> {
    let path_dirs: Vec<PathBuf> = own_env("PATH")
        .iter()
        .flat_map(std::env::split_paths)
        .collect();
    installed_electron_apps(
        &application_dirs(&data_dirs(&process_env)),
        home(BaseDir::Data, &process_env)
            .map(|dir| dir.join("applications"))
            .as_deref(),
        &path_dirs,
    )
}
