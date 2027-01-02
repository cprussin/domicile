//! Keeps an app on its own Electron from now on, for the "Use its own
//! browser" button of an app that couldn't open: the app joins the config's
//! `electron.except`. A config that can't be written, or that is code, gets a
//! temporary change instead, as Settings makes.

use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};

use domicile_config::{is_module, Config, ElectronConfig};
use domicile_control::{Request, Response};
use domicile_host::electron_entries::is_desk_script;
use domicile_protocol::{ConfigKey, ConfigOverride};
use domicile_xdg::whole_file;

use crate::written_json::WrittenJson;

/// Adds the app with the desktop file id `id` to `electron.except`, and takes
/// it off `electron.apps`. `ask` asks the running desktop, and `write`
/// replaces a file's text.
pub fn keep_its_own(
    id: &str,
    ask: &dyn Fn(&Request) -> Result<Response, String>,
    write: &dyn Fn(&Path, &str) -> io::Result<()>,
) -> Result<(), String> {
    let files = match ask(&Request::SettingsFiles)? {
        Response::SettingsFiles { files } => files,
        other => return Err(surprise(other)),
    };
    let changes = match ask(&Request::ConfigOverrides)? {
        Response::ConfigOverrides { overrides } => overrides,
        other => return Err(surprise(other)),
    };
    let text = match files.evaluated.as_ref().or(files.config.as_ref()) {
        Some(path) => text_of(path)?,
        None => NEW_CONFIG.to_string(),
    };
    let written = Config::parse(&text)
        .map_err(|why| why.to_string())?
        .electron;
    let now = with_changes(written, &changes)?;
    let next = excepted(&now, id);
    let is_changed = changes
        .iter()
        .any(|change| change.path.first() == Some(&ConfigKey::Name("electron".into())));
    match files.config {
        // A file edited under a temporary change wouldn't show.
        Some(path) if !is_module(&path) && !is_changed => {
            match write(&path, &with_electron(&text, &now, &next)?) {
                Ok(()) => Ok(()),
                Err(why) if is_read_only(&why) => change_for_now(&now, &next, ask),
                Err(why) => Err(format!("cannot write {}: {why}", path.display())),
            }
        }
        _ => change_for_now(&now, &next, ask),
    }
}

/// What a config starts as: every setting its default.
const NEW_CONFIG: &str = "{}\n";

/// What the file at `path` holds, or [`NEW_CONFIG`] if there is none yet.
fn text_of(path: &Path) -> Result<String, String> {
    let read = whole_file::read(path)
        .map_err(|why| format!("cannot read {}: {why}", path.display()))?
        .unwrap_or_else(|| NEW_CONFIG.into());
    String::from_utf8(read).map_err(|why| format!("{} is not text: {why}", path.display()))
}

/// `electron` under the temporary changes to its lists.
fn with_changes(
    electron: ElectronConfig,
    changes: &[ConfigOverride],
) -> Result<ElectronConfig, String> {
    let mut json = serde_json::json!({ "electron": electron });
    for change in changes {
        let Some(at) = change.path.iter().try_fold(&mut json, |at, key| match key {
            ConfigKey::Name(name) => at.get_mut(name),
            ConfigKey::Index(index) => at.get_mut(index),
        }) else {
            continue;
        };
        *at = serde_json::from_str(&change.value)
            .map_err(|why| format!("a temporary change is not JSON: {why}"))?;
    }
    serde_json::from_value(json["electron"].take())
        .map_err(|why| format!("the temporary changes to electron don't fit it: {why}"))
}

/// `electron` with `id` keeping its own Electron.
fn excepted(electron: &ElectronConfig, id: &str) -> ElectronConfig {
    let is_it = |listed: &String| {
        listed.strip_suffix(".desktop").unwrap_or(listed)
            == id.strip_suffix(".desktop").unwrap_or(id)
    };
    ElectronConfig {
        apps: electron
            .apps
            .iter()
            .filter(|listed| !is_it(listed))
            .cloned()
            .collect(),
        except: electron
            .except
            .iter()
            .filter(|listed| !is_it(listed))
            .cloned()
            .chain([id.to_string()])
            .collect(),
    }
}

/// The lists that differ from `now` in `next`, by key. `apps` comes first, as
/// the config refuses an app in both.
fn changed<'a>(
    now: &'a ElectronConfig,
    next: &'a ElectronConfig,
) -> impl Iterator<Item = (&'static str, &'a Vec<String>)> {
    [
        ("apps", &now.apps, &next.apps),
        ("except", &now.except, &next.except),
    ]
    .into_iter()
    .filter(|(_, now, next)| now != next)
    .map(|(key, _, next)| (key, next))
}

/// The config `text` with the lists of `next` that differ from `now`.
fn with_electron(
    text: &str,
    now: &ElectronConfig,
    next: &ElectronConfig,
) -> Result<String, String> {
    let mut config = WrittenJson::parse(text)?;
    let mut electron = match config.get("electron") {
        Some(electron) => WrittenJson::parse(electron)?,
        None => WrittenJson::default(),
    };
    for (key, list) in changed(now, next) {
        electron.set(
            key,
            serde_json::to_string_pretty(list).expect("a list is JSON"),
        );
    }
    config.set("electron", electron.text());
    Ok(format!("{}\n", config.text()))
}

/// Makes the changes from `now` to `next` until the desktop stops.
fn change_for_now(
    now: &ElectronConfig,
    next: &ElectronConfig,
    ask: &dyn Fn(&Request) -> Result<Response, String>,
) -> Result<(), String> {
    for (key, list) in changed(now, next) {
        let asked = ask(&Request::SetConfigOverride {
            path: vec![
                ConfigKey::Name("electron".into()),
                ConfigKey::Name(key.into()),
            ],
            value: serde_json::to_string(list).expect("a list is JSON"),
        })?;
        match asked {
            Response::ConfigOverrides { .. } => {}
            other => return Err(surprise(other)),
        }
    }
    Ok(())
}

/// Whether a write failed because the config isn't the user's to change, as
/// one Home Manager links from the Nix store isn't.
fn is_read_only(why: &io::Error) -> bool {
    matches!(
        why.kind(),
        ErrorKind::PermissionDenied | ErrorKind::ReadOnlyFilesystem
    )
}

fn surprise(response: Response) -> String {
    match response {
        Response::Refused { why } => why,
        other => format!("the desktop answered {other:?}"),
    }
}

/// `program` as the app's own command names it: a path, or the first of that
/// name in `path_dirs` that isn't the script the desktop runs it on the engine
/// with.
pub fn own_program(program: &str, path_dirs: &[PathBuf]) -> Option<PathBuf> {
    if program.contains('/') {
        Some(PathBuf::from(program))
    } else {
        path_dirs
            .iter()
            .map(|dir| dir.join(program))
            .find(|candidate| candidate.is_file() && !is_desk_script(candidate))
    }
}
