use std::fmt;

use std::collections::BTreeMap;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// Something a shell may do beyond drawing the desktop, as its package lists
/// it in `domicile.permissions`. See `docs/SHELL-PERMISSIONS.md`.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, JsonSchema,
)]
#[serde(rename_all = "kebab-case")]
pub enum Permission {
    /// The battery's charge.
    Battery,
    /// The screen's brightness, and the light in the room.
    Brightness,
    /// Volume, mute and the sound devices.
    Sound,
    /// Bluetooth adapters and devices.
    Bluetooth,
    /// The network and Wi-Fi: its state, joining and leaving. A profile's other
    /// settings, such as its DNS servers, need [`Permission::Dbus`].
    Network,
    /// The programs the config's `commands` names.
    Commands,
    /// The applications installed on the desk: listing and starting them, and
    /// opening a file with one.
    Apps,
    /// TVs near the desk, and casts to them.
    Casting,
    /// Keeping the desktop from going idle.
    KeepAwake,
    /// Notifying the user, hearing the notification pressed and taking it down.
    Notify,
    /// Reading any web page, one on the local network too, with no cookies.
    WebPages,
    /// The tray: clicking applications' icons, and reading and clicking the
    /// menus they show from them.
    Menus,
    /// The icon theme the config names.
    IconTheme,
    /// What plays, and its controls.
    Media,
    /// The machine's hardware, as the kernel describes it: `/sys`, and changes
    /// to its devices. Reads only.
    Hardware,
    /// Adding and removing monitors that only a capture shows, how each one is
    /// set up, its white point, and turning it off and on.
    Displays,
    /// Opening a web address in a browser window, and the links applications
    /// open. An address can carry what the shell knows to a site.
    Links,
    /// The names of the files in the home directory, by search.
    SearchFiles,
    /// What was copied, and putting it back on the clipboard.
    ClipboardHistory,
    /// Applications' notifications: closing, pressing and answering them.
    NotificationCenter,
    /// Answering what applications and sites ask the user: a file to open, the
    /// screen to share, an agent to let in.
    AppRequests,
    /// The agents let into the desk: seeing them, ending and forgetting them,
    /// and handing them windows.
    Agents,
    /// Asking the desk's assistant, which can use the whole desktop, and
    /// answering what it asks the user.
    Assistant,
    /// Pictures and recordings of the screen.
    Screen,
    /// Being an on-screen keyboard: what the focused field holds, and typing
    /// into it.
    ScreenKeyboard,
    /// Hearing the microphone, as the words said into it.
    Dictation,
    /// Finding where an application's window takes a login, and typing one
    /// there.
    FillLogins,
    /// The browser: its windows, web views in the shell, and videos in
    /// picture-in-picture.
    Browser,
    /// Reading a web page a browser window or web view shows, and clicking in
    /// it.
    ReadPages,
    /// Requests to any site with the browser's cookies, as the user.
    SignedInPages,
    /// The browser's extensions: their buttons, menus, shortcuts and settings,
    /// and switching them on and off.
    Extensions,
    /// The browser's downloads: seeing, canceling and clearing them.
    Downloads,
    /// Binding a key that types text, with no Ctrl, Alt or Super held. The
    /// shell hears each press, in every window.
    PlainKeys,
    /// Every file the user can read or write.
    Files,
    /// Starting any program, and so anything the user can do.
    Programs,
    /// Calling any D-Bus service, and hearing its signals.
    Dbus,
}

/// Its name on the wire, as `domicile.permissions` spells it.
impl fmt::Display for Permission {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.serialize(formatter)
    }
}

impl Permission {
    /// Whether every desktop needs it, so that listing it is enough. The user
    /// is asked about the rest.
    pub fn is_everyday(self) -> bool {
        match self {
            Permission::Battery
            | Permission::Brightness
            | Permission::Sound
            | Permission::Bluetooth
            | Permission::Network
            | Permission::Apps
            | Permission::Casting
            | Permission::KeepAwake
            | Permission::Notify
            | Permission::Menus
            | Permission::IconTheme
            | Permission::Media
            | Permission::Hardware
            | Permission::Displays
            | Permission::Links
            | Permission::SearchFiles
            | Permission::Browser
            | Permission::Extensions
            | Permission::Downloads => true,
            Permission::Commands
            | Permission::WebPages
            | Permission::ClipboardHistory
            | Permission::NotificationCenter
            | Permission::AppRequests
            | Permission::Agents
            | Permission::Assistant
            | Permission::Screen
            | Permission::ScreenKeyboard
            | Permission::Dictation
            | Permission::FillLogins
            | Permission::ReadPages
            | Permission::SignedInPages
            | Permission::PlainKeys
            | Permission::Files
            | Permission::Programs
            | Permission::Dbus => false,
        }
    }
}

/// The package a shell's page runs from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ShellPackage {
    /// What the desktop was told to run: a package's name and version, or a
    /// path.
    pub spec: String,
    /// The shell's name for itself, which could say anything.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Whether it came with Domicile or is part of the user's own setup, by
    /// where it was loaded from. The user is never asked about such a shell.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub bundled: bool,
    /// The permissions its package lists. `None` when it has no list, which
    /// allows everything. The launcher gives a shell the user is asked about an
    /// empty list instead.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub permissions: Option<Vec<Permission>>,
    /// Why it wants what it lists, in its own words, for the question before
    /// it first runs.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub reasons: BTreeMap<Permission, String>,
}

/// A shell the user runs or ran, and what it may do beyond the everyday, for
/// Settings.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct KnownShell {
    /// What the desktop was told to run, as [`ShellPackage::spec`].
    pub spec: String,
    /// The shell's name for itself, while it runs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Whether it draws the desktop now.
    pub running: bool,
    /// Whether it is trusted with all it lists, as [`ShellPackage::bundled`].
    pub bundled: bool,
    /// What the user is asked about, in the order its package lists it. Empty
    /// for a bundled one.
    pub permissions: Vec<PermissionSwitch>,
    /// The folders the user picked for it, which it can read.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub folders: Vec<String>,
}

/// Whether a shell may use `permission`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct PermissionSwitch {
    pub permission: Permission,
    pub allowed: bool,
}

/// What the user changed in Settings about a shell, by [`KnownShell::spec`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ShellPermissionChange {
    /// A switch they flipped.
    Switch {
        shell: String,
        permission: Permission,
        allowed: bool,
    },
    /// One of [`KnownShell::folders`] it may no longer read.
    TakeFolder { shell: String, folder: String },
}

impl ShellPermissionChange {
    /// The shell the change is about.
    pub fn shell(&self) -> &str {
        match self {
            Self::Switch { shell, .. } | Self::TakeFolder { shell, .. } => shell,
        }
    }
}

impl ShellPackage {
    /// The package at `spec`, which has no list.
    pub fn unlisted(spec: impl Into<String>) -> Self {
        Self {
            spec: spec.into(),
            name: None,
            bundled: false,
            permissions: None,
            reasons: BTreeMap::new(),
        }
    }

    /// Whether the package lists `permission`, or has no list.
    pub fn lists(&self, permission: Permission) -> bool {
        self.permissions
            .as_ref()
            .is_none_or(|listed| listed.contains(&permission))
    }
}
