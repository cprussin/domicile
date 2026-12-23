//! The extensions installed in the engine's profile, which the Settings app
//! lists, enables, disables and configures.
//!
//! The same shape crosses three hops, as [`crate::media_devices`] does: the
//! engine's command socket, the control socket and `domicile-app-host`.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// An extension's chrome://extensions settings, as the config's
/// `extensions.settings` spells them. Absent where the extension cannot use
/// one; when configuring, absent where it stays as it is.
pub use domicile_protocol::{ExtensionSettings, SiteAccess, SiteAccessMode};

/// One installed extension.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct InstalledExtension {
    pub id: String,
    pub name: String,
    pub description: String,
    /// The manifest's version, such as `1.0`.
    pub version: String,
    pub enabled: bool,
    /// The extension's options page, or none when it has no options page.
    pub options_url: Option<String>,
    /// Its settings, each one it can use.
    pub settings: ExtensionSettings,
    /// The file of its manifest icon closest to 128px, or none when its
    /// manifest names no icon. `domicile-app-host` sends the Settings app the
    /// image itself, and none of the path.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon_path: Option<String>,
    /// Its `chrome.commands`, its action's own (`_execute_action`) first.
    /// An engine that lists none sends none.
    #[serde(default)]
    pub commands: Vec<ExtensionCommand>,
}

/// One of an extension's commands and its keys, which `settings.commands`
/// changes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ExtensionCommand {
    pub name: String,
    /// What the extension says it does; empty for its action's own.
    pub description: String,
    /// The keys that run it, such as `Ctrl+Shift+K`, or empty for none.
    pub keys: String,
    /// Keys it was given and cannot have, since something else holds them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub blocked: Option<BlockedKeys>,
}

/// Keys a command was given that something else holds.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct BlockedKeys {
    pub keys: String,
    /// Who holds them, such as `Bitwarden: Lock the vault`, or `the desktop`
    /// for the shell's own keys.
    pub holder: String,
}
