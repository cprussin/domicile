//! The host Domicile's apps spawn. An app spawns it, with the compositor's
//! environment, and it stops when its stdin closes.
//!
//! The protocol is in this crate's library; this file reads the
//! environment, the files and the sockets. See `docs/SETTINGS.md` and
//! `docs/HISTORY.md`.

#![allow(
    clippy::print_stderr,
    reason = "each line is an error: stdout carries its replies to the app"
)]

use std::ffi::CString;
use std::io::Write;
use std::os::unix::ffi::OsStrExt as _;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::mpsc::channel;
use std::sync::{Arc, LazyLock, Mutex};
use std::time::SystemTime;

use domicile_app_host::assistant;
use domicile_app_host::folder_chooser::{choose_folder, connected};
use domicile_app_host::{
    answer, edited, event_message, replace, takes_long, watched, AppEvent, Host, ImportPlaces,
    Rereads,
};
use domicile_control::framed_json::{read_message, write_message};
use domicile_control::history::CLEAR_WITHIN;
use domicile_control::socket::{ask, listen, this_desktop, PATIENCE};
use domicile_control::{Request, Response, EXPORT_WITHIN};
use domicile_host::made_desktops;
use domicile_host::system_keyboard::system_keyboard;
use domicile_protocol::WatchTopic;
use domicile_xdg::base_dirs::BaseDir;
use notify::Watcher as _;

/// `domicile try-shell`'s exit status when the user said no to a new shell.
const SHELL_DECLINED: i32 = 3;

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        // stdout carries the replies to the app, so errors go to stderr.
        Err(why) => {
            eprintln!("domicile-app-host: {why}");
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<(), String> {
    // Reading agents' sign-ins can say a line, at the desktop's log levels.
    domicile_mcp::say_through(domicile_log::desk::say);
    let socket = this_desktop().map_err(|why| why.to_string())?;
    // The desktop waits up to PATIENCE on the engine for most requests, and
    // up to CLEAR_WITHIN to clear browsing data or imported visits. Going back
    // may build the configured shell, however long that takes.
    let desktop = socket.clone();
    let asking = move |request: &Request| {
        let patience = match request {
            Request::ClearBrowsingData(_) | Request::RemoveImportedVisits => {
                Some(CLEAR_WITHIN + PATIENCE)
            }
            Request::ExportLogs { .. } => Some(EXPORT_WITHIN),
            Request::LeaveShell => None,
            _ => Some(PATIENCE * 2),
        };
        ask(&desktop, request, patience).map_err(|why| why.to_string())
    };
    let output = Arc::new(Mutex::new(std::io::stdout()));
    watching(&asking, Arc::clone(&output))?;
    following_the_changes(socket, Arc::clone(&output));

    let home = std::env::var_os("HOME").map(PathBuf::from);
    let env = process_env;
    let web_status = domicile_mcp::web::status_file(&env);
    let signed_in = domicile_xdg::base_dirs::domicile_state(&env)
        .map(|directory| directory.join(domicile_mcp::SIGNED_IN_FILE));
    // Where `xdg-user-dirs` names the Downloads folder.
    let user_dirs = domicile_xdg::base_dirs::home(BaseDir::Config, &env)
        .and_then(|config| std::fs::read_to_string(config.join("user-dirs.dirs")).ok());
    let downloads = domicile_app_host::downloads(&env, user_dirs.as_deref(), home.as_deref());
    let desktops = domicile_xdg::base_dirs::home(BaseDir::Data, &env)
        .map(|data| made_desktops::directory(&data));
    let imports = import_places(&env, home.as_deref());
    let icon_dirs: Vec<PathBuf> = domicile_xdg::data_dirs::data_dirs(&env)
        .into_iter()
        .map(|dir| dir.join("icons"))
        .collect();
    let setup_pending = domicile_xdg::base_dirs::setup_pending(&env);
    // Read once, when an app first asks: the bus starts localed for it.
    let system_keyboard = LazyLock::new(|| {
        system_keyboard().unwrap_or_else(|why| {
            eprintln!("domicile-app-host: could not read the computer's keyboard layout: {why}");
            None
        })
    });
    let cursor_dirs = domicile_xdg::data_dirs::cursor_dirs(&env);
    let session_bus = || {
        connected(zbus::connection::Builder::session())
            .map_err(|why| format!("cannot reach the session bus: {why}"))
    };
    // The user may have a keyring to unlock first, however long that takes.
    let patient_bus = || {
        zbus::block_on(zbus::Connection::session())
            .map_err(|why| format!("cannot reach the session bus: {why}"))
    };
    let answering = move |message: &serde_json::Value| {
        let host = Host {
            ask: &asking,
            home: home.as_deref(),
            choose_folder: &|| choose_folder(&session_bus()?, "Load an unpacked extension"),
            assistant_account: &|| assistant::account(&session_bus()?),
            sign_out_assistant: &|| assistant::sign_out(&patient_bus()?),
            assistant_keys: &|| assistant::keys(&session_bus()?),
            set_assistant_key: &|provider, key| assistant::set_key(&patient_bus()?, provider, key),
            read: &|path| std::fs::read_to_string(path),
            read_bytes: &|path| std::fs::read(path),
            writable: &writable,
            write: &replace,
            web_status: web_status.as_deref(),
            signed_in: signed_in.as_deref(),
            clock: &|| {
                let since = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .expect("the clock is past 1970");
                u64::try_from(since.as_millis()).expect("the date fits")
            },
            downloads: downloads.as_deref(),
            icon_dirs: &icon_dirs,
            system_keyboard: &|| system_keyboard.clone(),
            cursor_dirs: &cursor_dirs,
            setup_pending: setup_pending.as_deref(),
            // `domicile open` picks the folder's handler.
            open: &|folder| {
                let status = domicile()?
                    .arg("open")
                    .arg(folder)
                    .status()
                    .map_err(|why| format!("cannot run domicile: {why}"))?;
                match status.success() {
                    true => Ok(()),
                    false => Err(format!("domicile open {} {status}", folder.display())),
                }
            },
            try_shell: &|shell| {
                // From `/`, so a package's name never finds a folder of that name
                // where the app was started.
                let ran = domicile()?
                    .arg("try-shell")
                    .arg(shell)
                    .current_dir("/")
                    .output()
                    .map_err(|why| format!("cannot run domicile: {why}"))?;
                let said = String::from_utf8_lossy(&ran.stderr);
                let said = said.trim();
                match ran.status.code() {
                    // The user kept the desktop they had, which is no failure.
                    Some(0 | SHELL_DECLINED) => Ok(()),
                    _ => Err(said.strip_prefix("error: ").unwrap_or(said).to_string()),
                }
            },
            desktops: desktops.as_deref(),
            imports: imports.as_ref(),
            now: &SystemTime::now,
            tell: &|event| say(&output, &event_message(event)),
        };
        say(&output, &answer(message, &host))
    };
    let answering = Arc::new(answering);
    let mut input = std::io::stdin().lock();
    while let Some(message) =
        read_message(&mut input).map_err(|why| format!("cannot read the app: {why}"))?
    {
        if takes_long(&message) {
            let answering = Arc::clone(&answering);
            // Left behind when the app closes stdin.
            std::thread::spawn(move || {
                if let Err(why) = answering(&message) {
                    eprintln!("domicile-app-host: {why}");
                }
            });
        } else {
            answering(&message)?;
        }
    }
    Ok(())
}

/// The `domicile` beside this binary, to run.
fn domicile() -> Result<std::process::Command, String> {
    let host = std::env::current_exe().map_err(|why| format!("cannot find myself: {why}"))?;
    Ok(std::process::Command::new(host.with_file_name("domicile")))
}

/// Where History's import looks and writes. `None` without a home.
fn import_places(
    env: &dyn Fn(&str) -> Option<String>,
    home: Option<&Path>,
) -> Option<ImportPlaces> {
    Some(ImportPlaces {
        config: domicile_xdg::base_dirs::home(BaseDir::Config, env)?,
        home: home?.to_path_buf(),
        cache: domicile_xdg::base_dirs::home(BaseDir::Cache, env)?.join("domicile"),
        record: domicile_xdg::base_dirs::domicile_state(env)?.join("history-imports.json"),
        changing: Mutex::new(()),
    })
}

/// Tells the app `{"type":"changed"}` whenever a settings file changes on
/// disk, so an edit elsewhere shows in the app. Runs until the process ends.
///
/// Watches each file's directory without recursing: a file is often replaced
/// by a rename, and its directory may be as large as the Nix store. A file
/// that is a link is followed again on each change, as it may lead elsewhere.
fn watching(
    asking: &dyn Fn(&Request) -> Result<Response, String>,
    output: Arc<Mutex<std::io::Stdout>>,
) -> Result<(), String> {
    let files = match asking(&Request::SettingsFiles)? {
        Response::SettingsFiles { files } => files,
        other => return Err(format!("the desktop answered {other:?} for its files")),
    };
    let (told, heard) = channel();
    let mut watcher = notify::recommended_watcher(told)
        .map_err(|why| format!("cannot watch the settings files: {why}"))?;
    let mut paths = edited(&files);
    let mut directories = Vec::new();
    watch_more(&mut watcher, &mut directories, &paths)?;
    std::thread::spawn(move || {
        for event in heard {
            let event = match event {
                Ok(event) => event,
                // The app still answers; it just misses edits made elsewhere.
                Err(why) => {
                    eprintln!("domicile-app-host: a watch failed: {why}");
                    continue;
                }
            };
            let changed =
                event.kind.is_create() || event.kind.is_modify() || event.kind.is_remove();
            if changed && event.paths.iter().any(|path| paths.contains(path)) {
                paths = edited(&files);
                // Watched before the app reads the files again, so it misses
                // no edit after that.
                let told = watch_more(&mut watcher, &mut directories, &paths)
                    .and(say(&output, &event_message(&AppEvent::Changed)));
                if let Err(why) = told {
                    eprintln!("domicile-app-host: {why}");
                }
            }
        }
    });
    Ok(())
}

/// Watches the directory of each of `paths` that is not in `directories`, and
/// adds it there.
fn watch_more(
    watcher: &mut notify::RecommendedWatcher,
    directories: &mut Vec<PathBuf>,
    paths: &[PathBuf],
) -> Result<(), String> {
    for directory in watched(paths) {
        if !directories.contains(&directory) {
            watcher
                .watch(&directory, notify::RecursiveMode::NonRecursive)
                .map_err(|why| format!("cannot watch {}: {why}", directory.display()))?;
            directories.push(directory);
        }
    }
    Ok(())
}

/// Tells the app `{"type":"changed"}` whenever the desktop's temporary
/// changes to the config change, as when the shell's theme toggle or the tray
/// makes one, so Settings shows it, whenever the desktop has taken up a changed
/// config, so what the engine makes of it does too, whenever the displays
/// change, and whenever the desk unlocks. Runs until the desktop hangs up.
fn following_the_changes(socket: PathBuf, output: Arc<Mutex<std::io::Stdout>>) {
    std::thread::spawn(move || {
        let mut rereads = Rereads::default();
        let followed = listen(
            &socket,
            &Request::Subscribe {
                topics: vec![
                    WatchTopic::ConfigOverrides,
                    WatchTopic::ConfigTakenUp,
                    WatchTopic::Displays,
                    WatchTopic::Status,
                ],
            },
            |response| match response {
                Response::Heard { message } => {
                    if rereads.on(&message) {
                        if let Err(why) = say(&output, &event_message(&AppEvent::Changed)) {
                            eprintln!("domicile-app-host: {why}");
                        }
                    }
                    true
                }
                other => {
                    eprintln!(
                        "domicile-app-host: the desktop answered {other:?} to following its \
                         temporary changes and lock, so Settings misses changes others make"
                    );
                    false
                }
            },
        );
        if let Err(why) = followed {
            eprintln!(
                "domicile-app-host: stopped following the desktop's temporary changes and \
                 lock, so Settings misses changes others make: {why}"
            );
        }
    });
}

/// Sends one message to the app. Replies and change notices share stdout.
fn say(output: &Mutex<std::io::Stdout>, message: &serde_json::Value) -> Result<(), String> {
    let mut output = output.lock().expect("no writer panics holding stdout");
    write_message(&mut *output, message)
        .and_then(|()| output.flush())
        .map_err(|why| format!("cannot answer the app: {why}"))
}

/// Whether this user may write `path`, following links: a link into the Nix
/// store is read-only. A missing file is written by creating it, so that asks
/// about its directory.
fn writable(path: &Path) -> bool {
    let path = match path.exists() {
        true => path,
        false => path.parent().expect("a settings file is in a directory"),
    };
    let path = CString::new(path.as_os_str().as_bytes()).expect("a path has no NUL byte");
    // SAFETY: `path` is a NUL-terminated string that outlives the call.
    unsafe { libc::access(path.as_ptr(), libc::W_OK) == 0 }
}

/// This process's environment, as the helpers it calls ask it: only the
/// variables named here and the XDG ones, each read by name so the security
/// gate sees it. A helper that asks for another is a bug, and panics.
fn process_env(name: &str) -> Option<String> {
    let value = match name {
        // Where the desktop's agents' web status is (domicile_mcp::web).
        "XDG_RUNTIME_DIR" => std::env::var("XDG_RUNTIME_DIR"),
        // The user's Downloads folder, when set (domicile_app_host::downloads).
        "XDG_DOWNLOAD_DIR" => std::env::var("XDG_DOWNLOAD_DIR"),
        other => return domicile_xdg::base_dirs::process_env(other),
    };
    value.ok()
}
