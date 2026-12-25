//! `domicile-app-host` run as an app runs it, against a stand-in desktop's
//! control socket.

use std::collections::BTreeMap;
use std::io::{BufRead as _, BufReader, Write as _};
use std::os::unix::fs::symlink;
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime};

use domicile_control::framed_json::{read_message, write_message};
use domicile_control::site_permissions::SiteSettings;
use domicile_control::{to_line, Request, Response, SettingsFiles, ShellTrial, TrialState};
use rusqlite::{params, Connection};
use serde_json::{json, Value};

/// How long a message the host owes may take before the test fails.
const OWED_WITHIN: Duration = Duration::from_secs(20);

#[test]
fn a_log_export_under_way_holds_up_no_other_request() {
    let mut app = App::with_config(|directory| {
        let config = directory.join("domicile.json");
        std::fs::write(&config, "{}").unwrap();
        config
    });
    app.asks(&json!({"id": 1, "type": "export_logs", "redact": true}));
    app.asks(&json!({"id": 2, "type": "site_permissions"}));
    assert_eq!(app.hears()["id"], json!(2));

    app.finish.send(()).unwrap();
    assert_eq!(
        app.hears(),
        json!({"id": 1, "type": "exported_logs", "path": "/logs.txt", "unhidden": null})
    );
}

/// Going back from a kept shell builds the config's, and may ask the user.
#[test]
fn a_switch_of_shells_under_way_holds_up_no_other_request() {
    let mut app = App::with_config(|directory| directory.join("domicile.json"));
    app.asks(&json!({"id": 1, "type": "leave_shell"}));
    app.asks(&json!({"id": 2, "type": "site_permissions"}));
    assert_eq!(app.hears()["id"], json!(2));

    app.finish.send(()).unwrap();
    assert_eq!(app.hears()["id"], json!(1));
}

#[test]
fn clearing_browsing_data_holds_up_no_other_request() {
    let mut app = App::with_config(|directory| directory.join("domicile.json"));
    app.asks(&json!({"id": 1, "type": "clear_browsing_data", "since": 0, "types": ["cache"]}));
    app.asks(&json!({"id": 2, "type": "site_permissions"}));
    assert_eq!(app.hears()["id"], json!(2));

    app.finish.send(()).unwrap();
    assert_eq!(app.hears(), json!({"id": 1, "type": "cleared"}));
}

#[test]
fn an_import_under_way_holds_up_only_the_removal_of_what_it_imports() {
    let mut app = App::with_config(|directory| {
        let profile = directory.join(".config/google-chrome/Default");
        std::fs::create_dir_all(&profile).unwrap();
        a_visit_a_minute_ago(&profile.join("History"));
        directory.join("domicile.json")
    });
    app.asks(&json!({"id": 1, "type": "import_history", "source": "google-chrome/Default"}));
    assert_eq!(
        app.hears(),
        json!({"type": "import_progress", "done": 0, "total": 1})
    );
    app.asks(&json!({"id": 2, "type": "remove_imported_history"}));
    app.asks(&json!({"id": 3, "type": "site_permissions"}));
    assert_eq!(app.hears()["id"], json!(3));

    app.finish.send(()).unwrap();
    assert_eq!(
        app.hears(),
        json!({"type": "import_progress", "done": 1, "total": 1})
    );
    assert_eq!(
        app.hears(),
        json!({"id": 1, "type": "imported_history", "added": 1})
    );
    assert_eq!(app.hears(), json!({"id": 2, "type": "deleted"}));
}

#[test]
fn an_edit_of_the_file_a_config_links_to_is_told() {
    let mut app = App::with_config(|directory| {
        for folder in ["config", "dotfiles", "moved"] {
            std::fs::create_dir(directory.join(folder)).unwrap();
        }
        std::fs::write(directory.join("dotfiles/domicile.json"), "{}").unwrap();
        std::fs::write(directory.join("moved/domicile.json"), "{}").unwrap();
        let config = directory.join("config/domicile.json");
        symlink("../dotfiles/domicile.json", &config).unwrap();
        config
    });
    // The host watches before it answers.
    app.asks(&json!({"id": 1, "type": "site_permissions"}));
    assert_eq!(app.hears()["id"], json!(1));

    let config = app.directory.path().join("config/domicile.json");
    // Removing the link and making another is one event each.
    std::fs::remove_file(&config).unwrap();
    assert_eq!(app.hears(), json!({"type": "changed"}));
    symlink("../moved/domicile.json", &config).unwrap();
    assert_eq!(app.hears(), json!({"type": "changed"}));

    std::fs::write(app.directory.path().join("moved/domicile.json"), "{ }").unwrap();
    assert_eq!(app.hears(), json!({"type": "changed"}));
}

#[test]
fn the_first_write_creates_the_config_file() {
    let mut app = App::with_config(|directory| directory.join("domicile.json"));
    app.asks(&json!({"id": 1, "type": "write", "file": "config", "text": "{}"}));
    let replied = std::iter::repeat_with(|| app.hears())
        .find(|message| *message != json!({"type": "changed"}));
    assert_eq!(replied, Some(json!({"id": 1, "type": "written"})));
    let config = app.directory.path().join("domicile.json");
    assert_eq!(std::fs::read_to_string(config).unwrap(), "{}");
}

/// An app with the host it spawned, and the desktop the host asks.
struct App {
    host: Child,
    input: ChildStdin,
    messages: Receiver<Value>,
    /// Finishes the log export, import or switch of shells under way.
    finish: Sender<()>,
    directory: tempfile::TempDir,
}

impl App {
    /// An app on a desktop whose config is the file `config` makes in the
    /// directory it is given.
    fn with_config(config: impl FnOnce(&Path) -> PathBuf) -> App {
        let directory = tempfile::tempdir().unwrap();
        let files = SettingsFiles {
            config: Some(config(directory.path())),
            ..SettingsFiles::default()
        };
        let socket = directory.path().join("desktop.sock");
        let desktop = UnixListener::bind(&socket).unwrap();
        let (finish, finishing) = channel();
        let finishing = Arc::new(Mutex::new(finishing));
        std::thread::spawn(move || {
            for asked in desktop.incoming() {
                let (files, finishing) = (files.clone(), Arc::clone(&finishing));
                std::thread::spawn(move || answer(&asked.unwrap(), files, &finishing));
            }
        });
        let mut host = Command::new(env!("CARGO_BIN_EXE_domicile-app-host"))
            .env("DOMICILE_SOCK", &socket)
            .env("HOME", directory.path())
            .env_remove("XDG_CACHE_HOME")
            .env_remove("XDG_CONFIG_HOME")
            .env_remove("XDG_STATE_HOME")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let mut output = host.stdout.take().unwrap();
        let (heard, messages) = channel();
        std::thread::spawn(move || {
            while let Some(message) = read_message(&mut output).unwrap() {
                // The test may end with messages left.
                let _ = heard.send(message);
            }
        });
        App {
            input: host.stdin.take().unwrap(),
            host,
            messages,
            finish,
            directory,
        }
    }

    fn asks(&mut self, request: &Value) {
        write_message(&mut self.input, request).unwrap();
    }

    fn hears(&self) -> Value {
        self.messages
            .recv_timeout(OWED_WITHIN)
            .expect("the host says something")
    }
}

impl Drop for App {
    fn drop(&mut self) {
        self.host.kill().unwrap();
        self.host.wait().unwrap();
    }
}

/// Makes Chrome's history at `path`, of one visit.
fn a_visit_a_minute_ago(path: &Path) {
    let history = Connection::open(path).unwrap();
    history
        .execute_batch(
            "CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT,
                 hidden INTEGER NOT NULL);
             CREATE TABLE visits (id INTEGER PRIMARY KEY, url INTEGER NOT NULL,
                 visit_time INTEGER NOT NULL, transition INTEGER NOT NULL);
             INSERT INTO urls VALUES (1, 'https://a.example/', 'A page', 0);",
        )
        .unwrap();
    let then = SystemTime::UNIX_EPOCH.elapsed().unwrap() - Duration::from_secs(60);
    history
        .execute(
            "INSERT INTO visits VALUES (1, 1, ?1, ?2)",
            params![
                // Chrome counts microseconds from 1601.
                i64::try_from(then.as_micros()).unwrap() + 11_644_473_600_000_000,
                0x3000_0000
            ],
        )
        .unwrap();
}

/// Answers one request as the desktop does. A log export, an import, clearing
/// browsing data and a switch of shells wait on `finishing`, and a
/// subscription hears nothing until the host hangs up.
fn answer(mut asked: &UnixStream, files: SettingsFiles, finishing: &Mutex<Receiver<()>>) {
    let mut request = String::new();
    let mut reader = BufReader::new(asked);
    reader.read_line(&mut request).unwrap();
    let response = match serde_json::from_str(&request).unwrap() {
        Request::SettingsFiles => Response::SettingsFiles { files },
        Request::SitePermissions => Response::SitePermissions(SiteSettings {
            defaults: BTreeMap::new(),
            sites: Vec::new(),
        }),
        Request::ExportLogs { .. } => {
            finishing.lock().unwrap().recv().unwrap();
            Response::ExportedLogs {
                file: PathBuf::from("/logs.txt"),
                unhidden: None,
            }
        }
        Request::ImportVisits { visits } => {
            finishing.lock().unwrap().recv().unwrap();
            Response::ImportedVisits {
                added: u32::try_from(visits.len()).unwrap(),
            }
        }
        Request::RemoveImportedVisits => Response::Deleted,
        Request::ClearBrowsingData(_) => {
            finishing.lock().unwrap().recv().unwrap();
            Response::Cleared
        }

        Request::LeaveShell => {
            finishing.lock().unwrap().recv().unwrap();
            Response::ShellTrial(ShellTrial {
                state: TrialState::Configured,
                shell: "Manganese".to_string(),
                back_to: None,
            })
        }
        Request::Subscribe { .. } => {
            reader.read_line(&mut request).unwrap();
            return;
        }
        other => panic!("the host asked {other:?}"),
    };
    asked.write_all(to_line(&response).as_bytes()).unwrap();
}
