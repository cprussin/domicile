//! What `domicile open` does with a file, folder or address.
//!
//! A web address opens in a browser window of the desktop, whatever
//! `mimeapps.list` says. Anything else runs the application its type's
//! default names: the type's own default, then its supertypes' (see
//! `domicile_xdg::shared_mime_info`), then an entry that declares one of
//! them. See `domicile_xdg::mime_apps::default_handler`. A file nothing opens
//! by its type that reads as text, such as a PEM key, opens as `text/plain`.
//! `domicile://settings/<page>`, `domicile://history/`, `domicile://scanner/` and
//! `domicile://files/<path>` run Domicile's own apps; see
//! `docs/architecture/APP-MODULES.md`.

use std::ffi::OsString;
use std::os::unix::ffi::OsStringExt as _;
use std::path::{Component, Path, PathBuf};

use domicile_host::links;
use domicile_host::uri::{percent_decoded, percent_encoded, scheme, PATH};
use domicile_xdg::desktop_entry::installed;
use domicile_xdg::mime_apps::Handler;
use domicile_xdg::opening::{file_handler, handler, hands_back, NoOpener};
pub use domicile_xdg::opening::{Places, DESKTOP};

use crate::address::{has_scheme, url_for};

/// Domicile's own apps that have an address, `domicile://<name>/`, by their
/// directory under `app-modules`.
const OWN_APPS: [&str; 4] = [FILES, "history", "scanner", "settings"];

/// The own app that shows folders.
const FILES: &str = "files";

/// The scheme of a link to a shell's page in Settings' gallery, as the website
/// writes one. A page can't open a `domicile:` address, which is the engine's.
const SHELL_LINK: &str = "domicile-shell";

/// The desktop file id that opens folders in Files.
const FOLDERS_IN_FILES: &str = "domicile-open-folder.desktop";

/// What ends Files' page to pick what it names, even a folder. The path is
/// percent-encoded, so holds no `?`. `apps/files/src/start.ts` reads it.
const PICKED: &str = "?pick";

/// What opening a target does.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Opening {
    /// Open this web address in a browser window of the desktop.
    Browse(String),
    /// Run this argv: `domicile open` has the desktop's compositor start it.
    Run(Vec<String>),
    /// Run Domicile's own app on its page, as `domicile-settings <page>` does.
    OwnApp(OwnApp),
}

/// One of Domicile's own apps, named by its address.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OwnApp {
    /// Its directory under `app-modules`: `files`, `history`, `scanner` or
    /// `settings`.
    pub name: &'static str,
    /// The page the address names, `privacy` in `domicile://settings/privacy`,
    /// which the app opens on as its `#<page>`. Files' is the absolute path,
    /// percent-encoded, of a folder to show or a file to pick in its folder.
    pub page: Option<String>,
}

/// Why a target cannot be opened.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum OpenError {
    #[error("cannot open {path}: {why}")]
    Unreadable { path: String, why: String },
    #[error(
        "no installed application opens {target} ({mime}). Name one in \
         ~/.config/mimeapps.list:\n\n    \
         [Default Applications]\n    \
         {mime}=<application>.desktop\n"
    )]
    NoApplication { target: String, mime: String },
    #[error("{id}, which opens {target}, has an Exec line that cannot be read")]
    UnreadableExec { id: String, target: String },
    #[error(
        "{id}, which opens {target}, runs {program}, which would ask domicile \
         to open it again"
    )]
    Loop {
        id: String,
        target: String,
        program: String,
    },
    #[error("cannot find the app module {target}: {why}")]
    NoModule { target: String, why: String },
    #[error(
        "{target} is Domicile's own app: its page is in no browser profile, \
         and it starts held by no agent"
    )]
    OwnAppTakesNoProfileOrAgent { target: String },
    #[error("no installed application is {id}")]
    NoSuchApp { id: String },
    #[error("{id} opens no files, so not {target}")]
    OpensNoFiles { id: String, target: String },
    #[error("{target} names a page its app does not have")]
    NoSuchPage { target: String },
    #[error("{target} is no file or folder, so it is in no folder")]
    NotAFile { target: String },
    #[error("this desktop has no terminal to open: set `terminal` in its config")]
    NoTerminal,
}

/// What `domicile open --app` does with a target.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AppOpening {
    /// Run the app module at `entry` in an app window, at `fragment` when
    /// there is one: `domicile://app-<id>/#<fragment>`, which the app reads
    /// as `location.hash`.
    Module {
        entry: String,
        fragment: Option<String>,
    },
    /// Open this address in an app window.
    Address(String),
    /// Run Domicile's own app on its page.
    OwnApp(OwnApp),
}

/// What opening `target`, relative to `here`, as an app does.
///
/// - An address opens in an app window, except Domicile's own, which runs its
///   app ([`own_app`]).
/// - An existing file runs as an app module, unless it is a web page
///   (`.html`, `.htm`), which opens in an app window as other addresses do.
/// - A folder opens in Files.
/// - A missing file is an error, not an app window that shows nothing.
/// - A module's path may end in `#<fragment>`, as an address does, when no
///   file has that whole name: the app window opens at that fragment, so
///   `settings.js#privacy` can open on a page of the app.
pub fn app_opening(target: &str, here: &Path) -> Result<AppOpening, OpenError> {
    if has_scheme(target) {
        return Ok(own_app(target)?.map_or_else(
            || AppOpening::Address(target.to_string()),
            AppOpening::OwnApp,
        ));
    }
    let path = here.join(target);
    let found = match std::fs::metadata(&path) {
        Ok(found) => found,
        Err(why) => {
            return match target.split_once('#') {
                Some((entry, fragment)) if !entry.is_empty() && is_module(&here.join(entry)) => {
                    Ok(AppOpening::Module {
                        entry: entry.to_string(),
                        fragment: Some(fragment.to_string()),
                    })
                }
                _ => Err(OpenError::NoModule {
                    target: target.to_string(),
                    why: why.to_string(),
                }),
            };
        }
    };
    if found.is_dir() {
        Ok(AppOpening::OwnApp(OwnApp {
            name: FILES,
            page: Some(files_page(target, &path)?),
        }))
    } else if !is_page(&path) {
        Ok(AppOpening::Module {
            entry: target.to_string(),
            fragment: None,
        })
    } else {
        Ok(AppOpening::Address(url_for(target, here)))
    }
}

/// Files' page at `path`, which the user named `target`.
fn files_page(target: &str, path: &Path) -> Result<String, OpenError> {
    // As the user named it, links and all, unless `..` needs them followed.
    let named = if path.components().any(|part| part == Component::ParentDir) {
        path.canonicalize()
    } else {
        std::path::absolute(path)
    }
    .map_err(|why| unreadable(target, &why))?;
    let named = named
        .to_str()
        .ok_or_else(|| unreadable(target, &std::io::ErrorKind::InvalidFilename.into()))?;
    // Files knows a folder by its path without the slash a shell completes it
    // with.
    let folder = match named.trim_end_matches('/') {
        "" => "/",
        folder => folder,
    };
    Ok(percent_encoded(folder, PATH))
}

fn unreadable(target: &str, why: &std::io::Error) -> OpenError {
    OpenError::Unreadable {
        path: target.to_string(),
        why: why.to_string(),
    }
}

/// Whether `path` is a web page, which opens in an app window as an address
/// does, not as a module.
fn is_page(path: &Path) -> bool {
    path.extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("html") || ext.eq_ignore_ascii_case("htm"))
}

/// Whether `path` is a file that runs as an app module.
fn is_module(path: &Path) -> bool {
    path.is_file() && !is_page(path)
}

/// What opening `target`, relative to `here`, does on the desk at `places`.
///
/// - `http:` and `https:` addresses browse.
/// - A `file:` address, or a path that is no address, opens as a file.
/// - Domicile's own addresses run its app ([`own_app`]).
/// - Any other address opens with its scheme's handler,
///   `x-scheme-handler/<scheme>`.
pub fn opening(target: &str, here: &Path, places: &Places) -> Result<Opening, OpenError> {
    Ok(match resolved(target, here, places)? {
        Resolved::Browse(url) => Opening::Browse(url),
        Resolved::Run { argv, .. } => Opening::Run(argv),
        Resolved::OwnApp(app) => Opening::OwnApp(app),
    })
}

/// The desktop file id of the application [`opening`] runs for `target`, or
/// `None` for a web address, which browses, or Domicile's own, which runs its
/// app. The launcher's "Open with" lists it first, so it agrees with what
/// Enter opens.
pub fn opener(target: &str, here: &Path, places: &Places) -> Result<Option<String>, OpenError> {
    Ok(match resolved(target, here, places)? {
        Resolved::Browse(_) | Resolved::OwnApp(_) => None,
        Resolved::Run { id, .. } => Some(id),
    })
}

/// The argv that opens the file or folder `target`, relative to `here`, with
/// the application whose desktop file id is `id`, as "Open with" does.
pub fn opening_with(
    id: &str,
    target: &str,
    here: &Path,
    places: &Places,
) -> Result<Vec<String>, OpenError> {
    let entry = installed(&places.application_dirs())
        .into_iter()
        .find(|entry| entry.id == id)
        .ok_or_else(|| OpenError::NoSuchApp { id: id.to_string() })?;
    entry
        .takes_file()
        .then(|| here.join(target))
        .and_then(|path| entry.file_command(&path.to_string_lossy(), places.terminal.as_deref()))
        .ok_or_else(|| OpenError::OpensNoFiles {
            id: id.to_string(),
            target: target.to_string(),
        })
}

/// What showing the file or folder `target`, a path relative to `here` or a
/// `file:` address, in its folder does: picks it in Files, or opens the folder
/// in the app the user opens folders with instead.
pub fn in_folder(target: &str, here: &Path, places: &Places) -> Result<Opening, OpenError> {
    let path = match scheme(target).as_deref() {
        Some("file") => here.join(file_path(target)),
        Some(_) => {
            return Err(OpenError::NotAFile {
                target: target.to_string(),
            })
        }
        None => here.join(target),
    };
    std::fs::symlink_metadata(&path).map_err(|why| unreadable(target, &why))?;
    let page = files_page(target, &path)?;
    // The root is in no folder.
    let folder = path.parent().unwrap_or(&path);
    Ok(match file_opening(target, folder, places)? {
        Resolved::Run { id, .. } if id == FOLDERS_IN_FILES => Opening::OwnApp(OwnApp {
            name: FILES,
            page: Some(format!("{page}{PICKED}")),
        }),
        Resolved::Run { argv, .. } => Opening::Run(argv),
        Resolved::Browse(url) => Opening::Browse(url),
        Resolved::OwnApp(app) => Opening::OwnApp(app),
    })
}

/// The argv that opens the desk's terminal in the folder `target`, relative to
/// `here`.
///
/// `env` moves there, rather than the compositor, so a terminal started again
/// after a crash comes back in its folder.
pub fn terminal_in(target: &str, here: &Path, places: &Places) -> Result<Vec<String>, OpenError> {
    let folder = here
        .join(target)
        .canonicalize()
        .map_err(|why| unreadable(target, &why))?;
    if !folder.is_dir() {
        return Err(unreadable(
            target,
            &std::io::ErrorKind::NotADirectory.into(),
        ));
    }
    let folder = folder
        .to_str()
        .ok_or_else(|| unreadable(target, &std::io::ErrorKind::InvalidFilename.into()))?;
    let terminal = places.terminal.clone().ok_or(OpenError::NoTerminal)?;
    Ok([vec!["env".into(), format!("--chdir={folder}")], terminal].concat())
}

/// Whether the desk at `places` opens folders in Files.
pub fn folders_open_in_files(places: &Places) -> bool {
    handler(&["inode/directory"], places).is_ok_and(|handler| handler.id == FOLDERS_IN_FILES)
}

/// Whether a shell page may claim `target`, an address whose scheme is
/// neither a web address's, nor `file`, nor one of Domicile's own. `domicile open` hands such a link to the page that claims its scheme,
/// if one does, before picking an application. See
/// `domicile_protocol::SystemRequest::ClaimLinks`.
pub fn claimable(target: &str) -> bool {
    scheme(target).is_some_and(|scheme| links::claimable(&scheme))
}

/// The own app `target` is the address of, `domicile://<name>/<page>`, or
/// `None` for any other target. A page the app cannot have is an error:
/// Settings' are letters and `-`, or `shells/` and a shell's name in an
/// address. Files' is any path, and the others have none.
///
/// The scheme and name are not case-sensitive, and a query and fragment are
/// dropped. Only the names in `OWN_APPS` have an address, so no address runs
/// a directory Domicile did not install.
pub fn own_app(target: &str) -> Result<Option<OwnApp>, OpenError> {
    // `scheme` read `domicile`, so the first bytes are `domicile:`.
    (scheme(target).as_deref() == Some("domicile"))
        .then(|| &target["domicile:".len()..])
        .and_then(|rest| rest.strip_prefix("//"))
        .and_then(named_app)
        .map(|app| match app.page.as_deref() {
            Some(page) if app.name != FILES && (app.name != "settings" || !is_page_name(page)) => {
                Err(OpenError::NoSuchPage {
                    target: target.to_string(),
                })
            }
            _ => Ok(app),
        })
        .transpose()
}

/// Whether `page` can name one of Settings' pages: letters and `-`, or a
/// shell's page in its gallery.
fn is_page_name(page: &str) -> bool {
    page.strip_prefix("shells/").is_some_and(is_shell_name)
        || page.chars().all(|c| c.is_ascii_alphabetic() || c == '-')
}

/// Whether `name` can be a shell's in an address, as the gallery makes one.
fn is_shell_name(name: &str) -> bool {
    !name.is_empty()
        && name
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// The page `domicile-settings <named>` opens: `named`, or a shell's page for a
/// `domicile-shell:<name>` link. A link that names none opens the gallery, so
/// a site can reach no other page.
pub fn settings_page(named: &str) -> String {
    match named.split_once(':') {
        Some((scheme, name)) if scheme.eq_ignore_ascii_case(SHELL_LINK) => {
            match is_shell_name(name) {
                true => format!("shells/{name}"),
                false => "shells".to_string(),
            }
        }
        _ => named.to_string(),
    }
}

/// Refuses a browser profile or an agent for Domicile's own app `target`.
/// `run_app` carries neither, so taking one would drop it unheard.
pub fn check_own_app(
    target: &str,
    profile: Option<&str>,
    agent: Option<u32>,
) -> Result<(), OpenError> {
    match (profile, agent) {
        (None, None) => Ok(()),
        _ => Err(OpenError::OwnAppTakesNoProfileOrAgent {
            target: target.to_string(),
        }),
    }
}

/// The own app `rest`, an address after its `domicile://`, names.
fn named_app(rest: &str) -> Option<OwnApp> {
    let rest = rest.find(['?', '#']).map_or(rest, |at| &rest[..at]);
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    let page = path.trim_end_matches('/');
    OWN_APPS
        .into_iter()
        .find(|name| host.eq_ignore_ascii_case(name))
        .map(|name| OwnApp {
            name,
            page: (!page.is_empty()).then(|| match name {
                FILES => format!("/{page}"),
                _ => page.to_string(),
            }),
        })
}

/// [`opening`], with the application that runs.
enum Resolved {
    Browse(String),
    Run { id: String, argv: Vec<String> },
    OwnApp(OwnApp),
}

fn resolved(target: &str, here: &Path, places: &Places) -> Result<Resolved, OpenError> {
    match scheme(target).as_deref() {
        Some("http" | "https") => Ok(Resolved::Browse(target.to_string())),
        Some("file") => file_opening(target, &here.join(file_path(target)), places),
        Some(other) => match own_app(target)? {
            Some(app) => Ok(Resolved::OwnApp(app)),
            None => {
                let mime = format!("x-scheme-handler/{other}");
                let handler = handler(&[&mime], places).map_err(|why| named(target, why))?;
                run(target, &handler, handler.command(target))
            }
        },
        None => file_opening(target, &here.join(target), places),
    }
}

/// Opening the file or folder at `path`, which the user named `target`. See
/// `domicile_xdg::opening::file_handler`.
fn file_opening(target: &str, path: &Path, places: &Places) -> Result<Resolved, OpenError> {
    let handler = file_handler(path, places).map_err(|why| named(target, why))?;
    run(
        target,
        &handler,
        handler.file_command(&path.to_string_lossy()),
    )
}

/// Running `command`, `handler`'s for `target`, unless it is unreadable or
/// would hand `target` back to `domicile open`.
fn run(
    target: &str,
    handler: &Handler,
    command: Option<Vec<String>>,
) -> Result<Resolved, OpenError> {
    let argv = command.ok_or_else(|| OpenError::UnreadableExec {
        id: handler.id.clone(),
        target: target.to_string(),
    })?;
    match hands_back(&argv) {
        true => Err(OpenError::Loop {
            id: handler.id.clone(),
            target: target.to_string(),
            program: Path::new(&argv[0])
                .file_name()
                .map(|name| name.to_string_lossy().into_owned())
                .unwrap_or_default(),
        }),
        false => Ok(Resolved::Run {
            id: handler.id.clone(),
            argv,
        }),
    }
}

/// Why nothing opens `target`.
fn named(target: &str, why: NoOpener) -> OpenError {
    match why {
        NoOpener::Unreadable(why) => OpenError::Unreadable {
            path: target.to_string(),
            why: why.to_string(),
        },
        NoOpener::NoApplication { mime } => OpenError::NoApplication {
            target: target.to_string(),
            mime,
        },
    }
}

/// The path a `file:` address names, percent-decoded. A host, query and
/// fragment are dropped: only this machine's files can be opened. A relative
/// path stays relative.
fn file_path(url: &str) -> PathBuf {
    let rest = &url["file:".len()..];
    let rest = rest.find(['?', '#']).map_or(rest, |at| &rest[..at]);
    let path = match rest.strip_prefix("//") {
        Some(authority) => authority.find('/').map_or("/", |at| &authority[at..]),
        None => rest,
    };
    PathBuf::from(OsString::from_vec(percent_decoded(path)))
}
