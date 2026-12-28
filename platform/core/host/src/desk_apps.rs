//! The applications installed on the desk, which open a file, and how each is
//! named and drawn, for a shell's `SystemRequest::Apps`, `OpenApp`,
//! `OpenTerminal`, `Openers`, `DefaultApps`, `AppNames`, `Icons` and
//! `DeskTerminal`.
//!
//! Read from the desktop entries, `mimeapps.list` and shared MIME info under
//! the XDG directories of the environment the desk's processes start in,
//! with `domicile_xdg`, the readers `domicile open` uses. Read on each call,
//! so an install or a changed default shows without a watch.

use std::io;
use std::path::Path;

use domicile_protocol::{AppName, FoundIcon, InstalledApp, Opener, SystemReply};
use domicile_xdg::app_names;
use domicile_xdg::desktop_entry::{installed, DesktopEntry};
use domicile_xdg::mime_apps::defaults;
use domicile_xdg::opening::{handler, hands_back, openers, Places};

use crate::named_icons::IconSearch;
use crate::uri::scheme;

/// Every application on the desk at `places` that has a command to run.
pub fn apps(places: &Places) -> SystemReply {
    SystemReply::Apps {
        apps: installed(&places.application_dirs())
            .iter()
            .filter_map(|entry| installed_app(entry, places))
            .collect(),
    }
}

/// What opens the file or folder at the absolute `path`.
pub fn opening(path: &Path, places: &Places) -> io::Result<SystemReply> {
    let found = openers(path, places)?;
    Ok(SystemReply::Openers {
        content_type: found.content_type,
        known: found.known,
        openers: found
            .apps
            .into_iter()
            .filter_map(|opener| {
                Some(Opener {
                    app: installed_app(&opener.entry, places)?,
                    command: opener.command,
                })
            })
            .collect(),
    })
}

/// The command that starts the application `id`.
pub fn command(id: &str, places: &Places) -> io::Result<Vec<String>> {
    installed(&places.application_dirs())
        .iter()
        .find(|entry| entry.id == id)
        .and_then(|entry| entry.command(places.terminal.as_deref()))
        .ok_or_else(|| not_found(format!("no application {id} to start")))
}

/// The command that starts the terminal the desk's config names.
pub fn terminal(places: &Places) -> io::Result<Vec<String>> {
    places
        .terminal
        .clone()
        .ok_or_else(|| not_found("the config names no terminal".into()))
}

/// The command that opens the file or folder at the absolute `path`: with
/// what `domicile open` runs, or with `app`, one of its openers.
pub fn file_command(path: &Path, app: Option<&str>, places: &Places) -> io::Result<Vec<String>> {
    let found = openers(path, places)?;
    found
        .apps
        .into_iter()
        // With none known, the openers are every application, to pick from.
        .find(|opener| app.map_or(found.known, |app| opener.entry.id == app))
        .map(|opener| opener.command)
        .ok_or_else(|| {
            not_found(match app {
                Some(app) => format!("{app} does not open {}", path.display()),
                None => format!("no application opens {}", path.display()),
            })
        })
}

/// The command that shows the file or folder at the absolute `path` in its
/// folder.
pub fn in_folder_command(path: &Path) -> io::Result<Vec<String>> {
    path.symlink_metadata()?;
    let path = path.to_str().ok_or(io::ErrorKind::InvalidFilename)?;
    Ok(["domicile", "open", "--in-folder", path]
        .map(Into::into)
        .to_vec())
}

/// The command that opens the address `url`.
pub fn address_command(url: &str) -> io::Result<Vec<String>> {
    address_scheme(url)?;
    Ok(["domicile", "open", url].map(Into::into).to_vec())
}

/// The application that opens the address `url`.
pub fn address_opener(url: &str, places: &Places) -> io::Result<SystemReply> {
    let id = match address_scheme(url)?.as_str() {
        "http" | "https" | "domicile" => None,
        scheme => handler(&[&format!("x-scheme-handler/{scheme}")], places)
            .ok()
            .filter(|found| found.command(url).is_some_and(|argv| !hands_back(&argv)))
            .map(|found| found.id),
    };
    Ok(SystemReply::AddressOpener { id })
}

/// `url`'s scheme. A path is no address, and a `file:` one is a file's.
fn address_scheme(url: &str) -> io::Result<String> {
    scheme(url)
        .filter(|scheme| scheme != "file")
        .ok_or_else(|| {
            io::Error::new(
                io::ErrorKind::InvalidInput,
                format!("{url} is not the address of a page or an application"),
            )
        })
}

fn not_found(message: String) -> io::Error {
    io::Error::new(io::ErrorKind::NotFound, message)
}

/// The ids `mimeapps.list` sets as `content_type`'s default.
pub fn default_apps(content_type: &str, places: &Places) -> SystemReply {
    SystemReply::DefaultApps {
        ids: defaults(content_type, &places.lists),
    }
}

/// Each of `ids` named and drawn by its desktop entry.
pub fn app_names(ids: &[String], places: &Places) -> SystemReply {
    SystemReply::AppNames {
        apps: ids
            .iter()
            .zip(app_names::apps(ids, &places.application_dirs()))
            .map(|(id, app)| AppName {
                id: id.clone(),
                name: app.name,
                icon: app.icon,
            })
            .collect(),
    }
}

/// Each of `names` found once, as [`IconSearch`] finds it, under the desk's
/// data directories.
pub fn icons(
    names: &[String],
    contexts: Vec<String>,
    size: u32,
    theme: Option<String>,
    places: &Places,
) -> SystemReply {
    let search = IconSearch {
        data_dirs: places.data_dirs.clone(),
        theme,
        contexts,
        size: size.into(),
        scale: 1,
    };
    let mut icons: Vec<FoundIcon> = Vec::new();
    for name in names {
        if !icons.iter().any(|found| found.name == *name) {
            icons.extend(search.find(name, None).map(|icon| FoundIcon {
                name: name.clone(),
                url: icon.url,
                symbolic: icon.symbolic,
            }));
        }
    }
    SystemReply::Icons { icons }
}

/// The terminal the desk's config names.
pub fn desk_terminal(places: &Places) -> SystemReply {
    SystemReply::DeskTerminal {
        argv: places.terminal.clone(),
    }
}

/// `entry` as the wire says it, or `None` when it has no command to run:
/// an unreadable `Exec`, or a `Terminal` entry on a desk with no terminal.
fn installed_app(entry: &DesktopEntry, places: &Places) -> Option<InstalledApp> {
    Some(InstalledApp {
        command: entry.command(places.terminal.as_deref())?,
        id: entry.id.clone(),
        name: entry.name.clone(),
        generic_name: entry.generic_name.clone(),
        keywords: entry.keywords.clone(),
        comment: entry.comment.clone(),
        icon: entry.icon.clone(),
        preview: entry.preview.clone(),
        window_class: entry.window_class.clone(),
        mime_types: entry.mime_types.clone(),
        terminal: entry.terminal,
        no_display: entry.no_display,
    })
}
