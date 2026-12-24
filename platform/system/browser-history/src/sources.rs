//! Finds the profiles whose history can be read.

use std::io::Read as _;
use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::regular_file;

/// A browser's profile that has a history.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Source {
    /// Names it among the sources, and stays the same between calls.
    pub id: String,
    /// The browser's name, such as `Google Chrome`.
    pub browser: &'static str,
    /// The profile's name in its browser, or its directory's.
    pub profile: String,
    /// The account signed in to the profile.
    pub account: Option<String>,
    /// The profile's `History` database.
    pub history: PathBuf,
}

/// Where each browser keeps its profiles, under the config home.
const IN_CONFIG: [(&str, &str); 7] = [
    ("Google Chrome", "google-chrome"),
    ("Google Chrome Beta", "google-chrome-beta"),
    ("Google Chrome Dev", "google-chrome-unstable"),
    ("Chromium", "chromium"),
    ("Brave", "BraveSoftware/Brave-Browser"),
    ("Microsoft Edge", "microsoft-edge"),
    ("Vivaldi", "vivaldi"),
];

/// Where a Flatpak or Snap of each keeps them, under the home directory.
const IN_HOME: [(&str, &str); 6] = [
    (
        "Google Chrome",
        ".var/app/com.google.Chrome/config/google-chrome",
    ),
    ("Chromium", ".var/app/org.chromium.Chromium/config/chromium"),
    ("Chromium", "snap/chromium/common/chromium"),
    (
        "Brave",
        ".var/app/com.brave.Browser/config/BraveSoftware/Brave-Browser",
    ),
    (
        "Microsoft Edge",
        ".var/app/com.microsoft.Edge/config/microsoft-edge",
    ),
    ("Vivaldi", ".var/app/com.vivaldi.Vivaldi/config/vivaldi"),
];

/// Chrome's own profiles, which no one browses in.
const NOT_BROWSED: [&str; 2] = ["Guest Profile", "System Profile"];

/// The most read of a `Local State`. Chrome's own is under a megabyte.
const LARGEST_STATE: u64 = 16 * 1024 * 1024;

/// Every profile with a history, by browser and then by directory.
pub fn sources(config: &Path, home: &Path) -> Vec<Source> {
    let in_config = IN_CONFIG
        .iter()
        .map(|(browser, place)| (*browser, *place, config.join(place)));
    let in_home = IN_HOME
        .iter()
        .map(|(browser, place)| (*browser, *place, home.join(place)));
    in_config
        .chain(in_home)
        .flat_map(|(browser, place, root)| profiles(browser, place, &root))
        .collect()
}

/// The profiles under `root`, a browser's user data directory. None when the
/// browser isn't installed, so the directory doesn't list.
fn profiles(browser: &'static str, place: &str, root: &Path) -> Vec<Source> {
    let Ok(entries) = std::fs::read_dir(root) else {
        return Vec::new();
    };
    let mut directories: Vec<String> = entries
        .filter_map(|entry| entry.ok()?.file_name().into_string().ok())
        .filter(|name| !NOT_BROWSED.contains(&name.as_str()))
        .filter(|name| root.join(name).join("History").is_file())
        .collect();
    directories.sort();
    let named = names(root);
    directories
        .into_iter()
        .map(|directory| {
            let about = |key: &str| {
                named
                    .get(&directory)
                    .and_then(|profile| profile.get(key))
                    .and_then(Value::as_str)
                    .filter(|value| !value.is_empty())
                    .map(str::to_string)
            };
            Source {
                id: format!("{place}/{directory}"),
                browser,
                profile: about("name").unwrap_or_else(|| directory.clone()),
                account: about("user_name"),
                history: root.join(&directory).join("History"),
            }
        })
        .collect()
}

/// What `Local State` says of each profile, by directory. Null when the
/// browser has written none that reads, and the directories name them.
fn names(root: &Path) -> Value {
    let mut text = Vec::new();
    regular_file::open(&root.join("Local State"))
        .and_then(|file| file.take(LARGEST_STATE).read_to_end(&mut text))
        .ok()
        .and_then(|_| serde_json::from_slice::<Value>(&text).ok())
        .and_then(|mut state| state.pointer_mut("/profile/info_cache").map(std::mem::take))
        .unwrap_or_default()
}
