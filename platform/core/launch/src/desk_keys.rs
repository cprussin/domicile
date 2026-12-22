//! Every shortcut the shell and applications hold, for Settings to list.

use std::cmp::Reverse;
use std::path::PathBuf;

use domicile_control::desk_keys::{AppKey, DeskKeys, ShellKey};
use domicile_protocol::{GlobalShortcut, ShellBinding, ShellCommandHelp};
use domicile_xdg::app_names::apps;

use crate::shell_usage::spelled_out;

/// The shell's `bindings`, described by its `commands`, and applications'
/// `shortcuts`, named by their entries under `application_dirs`.
pub fn desk_keys(
    bindings: Vec<ShellBinding>,
    commands: &[ShellCommandHelp],
    shortcuts: Vec<GlobalShortcut>,
    application_dirs: &[PathBuf],
) -> DeskKeys {
    let ids: Vec<String> = shortcuts
        .iter()
        .map(|shortcut| shortcut.app_id.clone())
        .collect();
    DeskKeys {
        shell: bindings
            .into_iter()
            .map(
                |ShellBinding {
                     mode,
                     chord,
                     action,
                 }| ShellKey {
                    description: description(&action, commands),
                    mode,
                    chord,
                    action,
                },
            )
            .collect(),
        apps: shortcuts
            .into_iter()
            .zip(apps(&ids, application_dirs))
            .map(|(shortcut, app)| AppKey {
                app: app.name,
                description: shortcut.description,
                chord: shortcut.chord,
            })
            .collect(),
    }
}

/// What the shell says `action` does, when it runs one of its commands. A
/// `hold` is what its press runs.
fn description(action: &str, commands: &[ShellCommandHelp]) -> Option<String> {
    let run = action
        .strip_prefix("hold ")
        .and_then(|hold| hold.split_once(" / "))
        .map_or(action, |(press, _)| press);
    let typed: Vec<String> = run
        .strip_prefix("send-shell ")?
        .split_whitespace()
        .map(str::to_string)
        .collect();
    commands
        .iter()
        .filter_map(|help| Some((spelled_out(&help.usage, &typed)?, help)))
        // The first of the closest.
        .min_by_key(|(spelled, _)| Reverse(*spelled))
        .map(|(_, help)| help.description.clone())
}
