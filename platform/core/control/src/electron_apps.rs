//! The Electron apps installed on the computer, as Settings lists them.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// An Electron app installed on the computer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct InstalledElectronApp {
    /// Its desktop file ids, the one menus show first: VS Code has a second
    /// entry for its links.
    pub ids: Vec<String>,
    /// The first entry's `Name`.
    pub name: String,
    /// Whether the engine runs it, as far as Domicile knows. One it doesn't
    /// keeps its own Electron unless `electron.apps` lists it.
    pub can_run: bool,
}
