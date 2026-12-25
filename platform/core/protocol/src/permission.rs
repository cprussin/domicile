use std::collections::BTreeMap;
use std::fmt;
use std::str::FromStr;

use schemars::JsonSchema;
use serde::de::value::{Error as ValueError, StrDeserializer};
use serde::{Deserialize, Serialize};

use crate::is_origin;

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
    /// Using any website as the user: requests with the browser's cookies, and
    /// reading and clicking in the pages it shows. One permission, since either
    /// does what the other does.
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
            | Permission::SignedInPages
            | Permission::PlainKeys
            | Permission::Files
            | Permission::Programs
            | Permission::Dbus => false,
        }
    }
}

/// The website a shell may use, as its origin: `https://mail.example.com`. Not
/// one over http, which anyone on the way could answer for.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, JsonSchema)]
#[serde(try_from = "String", into = "String")]
#[schemars(inline, with = "String")]
pub struct Site(String);

impl TryFrom<String> for Site {
    type Error = String;

    fn try_from(text: String) -> Result<Self, String> {
        if text.starts_with("https://") && is_origin(&text) {
            Ok(Self(text))
        } else {
            Err(format!(
                "'{text}' is not a site a shell may name. Write https, a lowercase name and a \
                 port if it is not 443, as in https://mail.example.com, with no path and no \
                 wildcard."
            ))
        }
    }
}

impl From<Site> for String {
    fn from(site: Site) -> Self {
        site.0
    }
}

impl fmt::Display for Site {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.0)
    }
}

/// A site a shell may use as the user: [`Permission::SignedInPages`] there
/// alone.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ListedSite {
    pub site: Site,
    /// Why it wants to, in its own words, where its package lists the site.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

impl ListedSite {
    /// What listing it asks for.
    pub fn wanted(&self) -> Wanted {
        Wanted {
            permission: Permission::SignedInPages,
            site: Some(self.site.clone()),
        }
    }
}

/// A permission a shell asks for: on one site, or wherever it applies. The
/// user's answer is kept under its spelling, `screen` or
/// `signed-in-pages https://example.com`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Wanted {
    pub permission: Permission,
    pub site: Option<Site>,
}

impl From<Permission> for Wanted {
    fn from(permission: Permission) -> Self {
        Self {
            permission,
            site: None,
        }
    }
}

impl fmt::Display for Wanted {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match &self.site {
            Some(site) => write!(formatter, "{} {site}", self.permission),
            None => self.permission.fmt(formatter),
        }
    }
}

impl FromStr for Wanted {
    type Err = String;

    fn from_str(text: &str) -> Result<Self, String> {
        let (name, site) = match text.split_once(' ') {
            Some((name, site)) => (name, Some(Site::try_from(site.to_string())?)),
            None => (text, None),
        };
        let permission = Permission::deserialize(StrDeserializer::<ValueError>::new(name))
            .map_err(|why| why.to_string())?;
        Ok(Self { permission, site })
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
    /// The sites it lists, beyond `permissions`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sites: Vec<ListedSite>,
    /// Why it wants what `permissions` lists, in its own words, for the question before
    /// it first runs.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub reasons: BTreeMap<Permission, String>,
    /// Who published it. `None` for one whose spec says that itself, such as a
    /// file or a GitHub repository, or that wasn't checked.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub publisher: Option<ShellPublisher>,
}

/// Who published a shell's package, by the signed record of its build.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ShellPublisher {
    /// A link to the project it was built from. `None` when nobody can tell.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repository: Option<String>,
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
    /// The one site it is for, or every one it applies to.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub site: Option<Site>,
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
        /// As [`PermissionSwitch::site`].
        #[serde(default, skip_serializing_if = "Option::is_none")]
        site: Option<Site>,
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
            sites: Vec::new(),
            reasons: BTreeMap::new(),
            publisher: None,
        }
    }

    /// Whether the package lists `permission`, or has no list.
    pub fn lists(&self, permission: Permission) -> bool {
        self.permissions
            .as_ref()
            .is_none_or(|listed| listed.contains(&permission))
    }

    /// What the package lists that covers `wanted`: the same, or the
    /// permission for every site. `None` when it lists neither.
    pub fn listing(&self, wanted: &Wanted) -> Option<Wanted> {
        let on_the_site = self.on_sites().any(|(listed, _)| listed == *wanted);
        if on_the_site {
            Some(wanted.clone())
        } else {
            self.lists(wanted.permission)
                .then(|| wanted.permission.into())
        }
    }

    /// Each site the package lists, and why it wants it. None when it lists every
    /// site too: that is one question, and one answer.
    pub fn on_sites(&self) -> impl Iterator<Item = (Wanted, Option<&String>)> {
        let narrower = !self.lists(Permission::SignedInPages);
        self.sites
            .iter()
            .filter(move |_| narrower)
            .map(|listed| (listed.wanted(), listed.reason.as_ref()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn site(text: &str) -> Site {
        Site::try_from(text.to_string()).expect("a site")
    }

    #[test]
    fn a_site_is_one_https_origin() {
        for text in ["https://mail.example.com", "https://localhost:8443"] {
            assert_eq!(site(text).to_string(), text);
        }
        for text in [
            "http://mail.example.com",
            "wss://mail.example.com",
            "https://mail.example.com/",
            "https://mail.example.com:443",
            "https://*.example.com",
            "https://Mail.example.com",
            "https://mail=screen.example",
            "https://a.example,https://b.example",
            "mail.example.com",
            "https://",
        ] {
            assert!(
                Site::try_from(text.to_string()).is_err(),
                "{text} is a site"
            );
        }
    }

    #[test]
    fn what_a_shell_wants_is_read_as_it_is_spelled() {
        for wanted in [
            Permission::Screen.into(),
            Wanted {
                permission: Permission::SignedInPages,
                site: Some(site("https://mail.example.com")),
            },
        ] {
            assert_eq!(wanted.to_string().parse(), Ok(wanted));
        }
        for text in [
            "later",
            "signed-in-pages mail.example.com",
            "signed-in-pages ",
        ] {
            assert!(text.parse::<Wanted>().is_err(), "{text}");
        }
    }

    #[test]
    fn a_package_that_lists_every_site_covers_each() {
        let on = |text| Wanted {
            permission: Permission::SignedInPages,
            site: Some(site(text)),
        };
        let package = |permissions| ShellPackage {
            permissions: Some(permissions),
            sites: vec![ListedSite {
                site: site("https://a.example"),
                reason: None,
            }],
            ..ShellPackage::unlisted("a-shell")
        };

        let narrow = package(vec![]);
        assert_eq!(
            narrow.listing(&on("https://a.example")),
            Some(on("https://a.example"))
        );
        assert_eq!(narrow.listing(&on("https://b.example")), None);
        assert_eq!(narrow.listing(&Permission::SignedInPages.into()), None);

        let broad = package(vec![Permission::SignedInPages]);
        assert_eq!(
            broad.listing(&on("https://b.example")),
            Some(Permission::SignedInPages.into())
        );
    }
}
