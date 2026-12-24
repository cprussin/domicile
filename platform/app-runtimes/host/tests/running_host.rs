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
use std::time::Duration;

use domicile_control::framed_json::{read_message, write_message};
use domicile_control::site_permissions::SiteSettings;
use domicile_control::{to_line, Request, Response, SettingsFiles};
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

    app.exported.send(()).unwrap();
    assert_eq!(
        app.hears(),
        json!({"id": 1, "type": "exported_logs", "path": "/logs.txt", "unhidden": null})
    );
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
    /// Finishes the log export under way.
    exported: Sender<()>,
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
        let (exported, exporting) = channel();
        let exporting = Arc::new(Mutex::new(exporting));
        std::thread::spawn(move || {
            for asked in desktop.incoming() {
                let (files, exporting) = (files.clone(), Arc::clone(&exporting));
                std::thread::spawn(move || answer(&asked.unwrap(), files, &exporting));
            }
        });
        let mut host = Command::new(env!("CARGO_BIN_EXE_domicile-app-host"))
            .env("DOMICILE_SOCK", &socket)
            .env("HOME", directory.path())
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
            exported,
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

/// Answers one request as the desktop does. A log export waits on
/// `exporting`, and a subscription hears nothing until the host hangs up.
fn answer(mut asked: &UnixStream, files: SettingsFiles, exporting: &Mutex<Receiver<()>>) {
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
            exporting.lock().unwrap().recv().unwrap();
            Response::ExportedLogs {
                file: PathBuf::from("/logs.txt"),
                unhidden: None,
            }
        }
        Request::Subscribe { .. } => {
            reader.read_line(&mut request).unwrap();
            return;
        }
        other => panic!("the host asked {other:?}"),
    };
    asked.write_all(to_line(&response).as_bytes()).unwrap();
}
