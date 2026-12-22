//! The keys and gestures the shell and applications hold, as Settings lists
//! them.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// Answers `desk_keys`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct DeskKeys {
    /// The shell's, in the order its pages bind them.
    pub shell: Vec<ShellKey>,
    /// Applications', through the GlobalShortcuts portal.
    pub apps: Vec<AppKey>,
}

/// A key or gesture the shell binds. See `domicile_protocol::ShellBinding`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ShellKey {
    pub mode: String,
    pub chord: String,
    pub action: String,
    /// What the shell says its command does; absent when the action is not
    /// one it describes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

/// A shortcut an application holds.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AppKey {
    /// The application's name, not its id.
    pub app: String,
    pub description: String,
    pub chord: String,
}
