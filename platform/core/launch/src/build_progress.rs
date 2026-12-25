//! Parses the shell builder's stdout and renders it as a progress bar.
//!
//! The builder writes one JSON line per step, ending with `built` or `failed`,
//! or, serving a shell for `domicile dev`, `serving` until it is stopped.
//! Other lines are build log, kept to show if the build fails.

use std::path::PathBuf;

use domicile_control::shell_origin::ShellOrigin;
use serde::Deserialize;

use crate::paint::{Paint, Style};
use crate::shell_path::{Shell, ShellFiles};
use crate::shell_update::{Current, Installed, Listed, Update};

/// A build step.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Step {
    /// Looking for updates to shells.
    Looking,
    Resolving,
    Installing(Vec<String>),
    Bundling,
}

/// One parsed line of the builder's stdout.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Heard {
    Step(Step),
    /// The built module and the directory it is served from.
    Built(Shell),
    /// A dev server is serving the shell, until it is stopped.
    Serving(Shell),
    /// A config module was evaluated to the JSON file `config`. `shell` is
    /// whether it exports a `Shell`.
    Evaluated {
        config: PathBuf,
        shell: bool,
    },
    /// A shell package ran for the first time.
    Installed(Installed),
    /// A shell has nothing to update to.
    Current(Current),
    /// A shell's update, which the builder makes once `accept` is on its
    /// stdin.
    Update(Box<Update>),
    /// The update was made.
    Updated,
    /// The update was turned down.
    Kept,
    /// A shell that has a version, and what it can update to.
    Listed(Listed),
    /// The build failed, with the builder's message.
    Failed(String),
    /// A build log line.
    Log(String),
}

#[derive(Deserialize)]
#[serde(tag = "step", rename_all = "lowercase")]
enum Line {
    Looking,
    Resolving,
    Installing {
        packages: Vec<String>,
    },
    Bundling,
    Built {
        root: PathBuf,
        module: PathBuf,
        origins: Vec<String>,
        package: serde_json::Value,
    },
    Evaluated {
        config: PathBuf,
        shell: bool,
    },
    Serving {
        socket: PathBuf,
        module: PathBuf,
        origins: Vec<String>,
        package: serde_json::Value,
    },
    Installed(Installed),
    Current(Current),
    Update(Box<Update>),
    Updated,
    Kept,
    Listed(Listed),
    Failed {
        why: String,
    },
}

/// Parses one line of builder output.
pub fn heard(line: &str) -> Heard {
    match serde_json::from_str::<Line>(line) {
        Ok(Line::Looking) => Heard::Step(Step::Looking),
        Ok(Line::Resolving) => Heard::Step(Step::Resolving),
        Ok(Line::Installing { packages }) => Heard::Step(Step::Installing(packages)),
        Ok(Line::Bundling) => Heard::Step(Step::Bundling),
        Ok(Line::Built {
            root,
            module,
            origins,
            package,
        }) => shell(root, module, ShellFiles::Directory, origins, package)
            .map_or_else(Heard::Failed, Heard::Built),
        Ok(Line::Evaluated { config, shell }) => Heard::Evaluated { config, shell },
        Ok(Line::Serving {
            socket,
            module,
            origins,
            package,
        }) => shell(socket, module, ShellFiles::DevServer, origins, package)
            .map_or_else(Heard::Failed, Heard::Serving),
        Ok(Line::Installed(shell)) => Heard::Installed(shell),
        Ok(Line::Current(shell)) => Heard::Current(shell),
        Ok(Line::Update(update)) => Heard::Update(update),
        Ok(Line::Updated) => Heard::Updated,
        Ok(Line::Kept) => Heard::Kept,
        Ok(Line::Listed(shell)) => Heard::Listed(shell),
        Ok(Line::Failed { why }) => Heard::Failed(why),
        Err(_) => Heard::Log(line.to_string()),
    }
}

/// The shell the builder made, or why its `package.json` names an origin or a
/// permission there is none of.
fn shell(
    root: PathBuf,
    module: PathBuf,
    files: ShellFiles,
    origins: Vec<String>,
    package: serde_json::Value,
) -> Result<Shell, String> {
    Ok(Shell {
        root,
        module,
        files,
        origins: origins
            .into_iter()
            .map(ShellOrigin::try_from)
            .collect::<Result<_, _>>()
            .map_err(|why| why.to_string())?,
        package: serde_json::from_value(package).map_err(|why| {
            format!("the shell's package.json lists `domicile.permissions`, `domicile.sites` or `domicile.reasons` wrongly: {why}")
        })?,
    })
}

/// Renders `step` as a terminal progress line, its mark filling with the
/// steps.
pub fn bar(paint: Paint, step: &Step) -> String {
    let (mark, saying) = match step {
        Step::Looking => {
            return format!(
                "  {} Looking for updates",
                paint.style(Style::Placeholder, "⠁")
            )
        }
        Step::Resolving => ("⠁", "reading what it imports".to_string()),
        Step::Installing(packages) => ("⠃", format!("installing {}", packages.join(", "))),
        Step::Bundling => ("⠇", "bundling".to_string()),
    };
    format!(
        "  {} Building shell {} {saying}",
        paint.style(Style::Placeholder, mark),
        paint.style(Style::Dim, "·")
    )
}
