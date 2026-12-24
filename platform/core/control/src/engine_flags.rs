//! Chromium's flags as the running engine has them, which the Settings app
//! lists and changes.
//!
//! The same shape crosses three hops, as [`crate::site_permissions`] does: the
//! engine's command socket, the control socket and `domicile-app-host`.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// Every flag the engine was built with.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct EngineFlags {
    pub flags: Vec<EngineFlag>,
    /// The engine started without the chosen flags, because it kept failing
    /// with them or was told to.
    pub left_out: bool,
}

/// One of Chromium's flags.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct EngineFlag {
    /// Its name in `chrome://flags/#<id>`, such as `overlay-scrollbars`.
    pub id: String,
    pub name: String,
    pub description: String,
    /// What it can be set to. The first is its default.
    pub options: Vec<String>,
    /// The option it is set to, an index into `options`.
    pub chosen: u32,
    /// The option the engine started with, an index into `options`.
    pub running: u32,
    /// Whether its feature is on in the running engine. Absent for a flag that
    /// is a command-line switch.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub on: Option<bool>,
    /// The text of a flag that takes some, such as a list of sites.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    /// The text the engine started with.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub running_text: Option<String>,
    /// Why it can't be changed. Absent for one that can.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unavailable: Option<FlagUnavailable>,
}

/// Why a flag can't be changed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct FlagUnavailable {
    pub reason: FlagReason,
    /// What it is about: the platforms a flag is for, what a site or an
    /// extension could do, or the switch that sets the flag. Empty when the
    /// reason says it all.
    pub detail: String,
}

/// The kinds of reason a flag can't be changed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum FlagReason {
    /// It is for other operating systems.
    Platform,
    /// It is for a part of Chrome that Domicile doesn't have.
    MissingPart,
    /// It would weaken a protection.
    Protection,
    /// Nobody has checked what it does to Domicile yet.
    Unchecked,
    /// The engine's command line sets it.
    CommandLine,
}

/// The option to set a flag to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct FlagChoice {
    /// The flag's id.
    pub flag: String,
    /// An index into its options.
    pub option: u32,
    /// The text of a flag that takes some.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
}
