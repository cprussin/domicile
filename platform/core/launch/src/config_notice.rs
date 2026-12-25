//! What a notification says about a config the desktop does not run.
//!
//! A toast shows about two lines, so each body leads with what is wrong.

use std::path::{Path, PathBuf};

/// What the launcher says before why the builder failed.
pub const DID_NOT_BUILD: &str = "the shell did not build: ";

/// A notification about the config.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfigNotice {
    pub summary: String,
    pub body: String,
}

impl ConfigNotice {
    /// A login passed over `config`, as `why` says. `then` is what it runs on
    /// instead.
    pub fn mistake(config: &Path, why: &str, then: &str) -> Self {
        Self {
            summary: format!("{} has a mistake", name(config)),
            body: format!("{}\n{then}", reason(config, why)),
        }
    }

    /// An edit to `config` did not load, as `why` says.
    pub fn did_not_reload(config: &Path, why: &str) -> Self {
        Self {
            summary: format!("{} did not reload", name(config)),
            body: reason(config, why),
        }
    }

    /// A login found `configs`, which are all in one directory, and runs none
    /// of them.
    pub fn several(configs: &[PathBuf]) -> Self {
        let names: Vec<String> = configs.iter().map(|config| name(config)).collect();
        Self {
            summary: "You have more than one config".into(),
            body: format!(
                "Keep one of {} in {}, then log out and in. Until then the desktop is on the \
                 last settings that worked.",
                names.join(" and "),
                configs[0]
                    .parent()
                    .expect("a config is in the config directory")
                    .display()
            ),
        }
    }
}

/// `why` without what the title says, or the folder `config` is in.
fn reason(config: &Path, why: &str) -> String {
    let why = why.strip_prefix(DID_NOT_BUILD).unwrap_or(why).trim_end();
    match config.parent() {
        Some(folder) => why.replace(&format!("{}/", folder.display()), ""),
        None => why.to_string(),
    }
}

fn name(config: &Path) -> String {
    config
        .file_name()
        .unwrap_or(config.as_os_str())
        .to_string_lossy()
        .into_owned()
}
