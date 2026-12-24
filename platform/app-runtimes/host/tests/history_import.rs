//! Imports made-up browser profiles.

use std::cell::{Cell, RefCell};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime};

use domicile_app_host::{answer, event_message, Host, ImportPlaces};
use domicile_control::history::ImportedVisit;
use domicile_control::{Request, Response};
use rusqlite::{params, Connection};
use serde_json::{json, Value};

const NOW: Duration = Duration::from_secs(1_790_000_000);
const EPOCH_FROM_1601: i64 = 11_644_473_600_000_000;

#[test]
fn a_profile_is_listed_with_its_last_import() {
    let desk = Desk::new();
    desk.visit("https://a.example/", 1);
    let listed = |last_import: Value| {
        json!({
            "id": 1,
            "type": "import_sources",
            "imported": !last_import.is_null(),
            "sources": [{
                "id": "google-chrome/Default",
                "from": "Google Chrome",
                "profile": "Default",
                "account": null,
                "last_import": last_import,
            }],
        })
    };

    assert_eq!(desk.ask("import_sources"), listed(Value::Null));
    desk.import();
    assert_eq!(
        desk.ask("import_sources"),
        listed(json!(1_790_000_000_000.0))
    );
}

#[test]
fn an_import_sends_the_engine_each_visit_and_says_how_far_it_got() {
    let desk = Desk::new();
    desk.visit("https://a.example/", 2);
    desk.visit("https://b.example/", 1);

    assert_eq!(
        desk.import(),
        json!({"id": 1, "type": "imported_history", "added": 2})
    );
    assert_eq!(
        desk.sent.take(),
        [vec![
            visit("https://a.example/", 2),
            visit("https://b.example/", 1)
        ],]
    );
    assert_eq!(
        desk.told.take(),
        [
            json!({"type": "import_progress", "done": 0, "total": 2}),
            json!({"type": "import_progress", "done": 2, "total": 2}),
        ]
    );
}

#[test]
fn a_visit_older_than_the_engine_keeps_is_left_out() {
    let desk = Desk::new();
    desk.visit("https://old.example/", 91 * 24 * 60);
    desk.visit("https://a.example/", 89 * 24 * 60);
    desk.import();
    assert_eq!(desk.urls(), ["https://a.example/"]);
}

#[test]
fn a_second_import_sends_only_what_is_new() {
    let desk = Desk::new();
    desk.visit("https://a.example/", 2);
    desk.import();
    desk.sent.take();

    assert_eq!(desk.import()["added"], 0);
    assert!(desk.sent.borrow().is_empty());

    desk.visit("https://b.example/", 1);
    desk.import();
    assert_eq!(desk.urls(), ["https://b.example/"]);
}

#[test]
fn a_long_history_goes_in_requests_the_engine_takes() {
    let desk = Desk::new();
    let long = format!("https://a.example/{}", "x".repeat(4000));
    for minutes in (1..=40).rev() {
        desk.visit(&long, minutes);
    }

    assert_eq!(desk.import()["added"], 40);
    let sent = desk.sent.take();
    assert_eq!(sent.iter().map(Vec::len).sum::<usize>(), 40);
    for visits in sent {
        let request = serde_json::to_string(&Request::ImportVisits { visits }).unwrap();
        assert!(request.len() < 64 * 1024, "{} bytes", request.len());
    }
    let told = desk.told.take();
    assert_eq!(
        told.last(),
        Some(&json!({"type": "import_progress", "done": 40, "total": 40}))
    );
}

#[test]
fn an_import_the_engine_refused_starts_over_next_time() {
    let desk = Desk {
        refuse: true,
        ..Desk::new()
    };
    desk.visit("https://a.example/", 1);
    assert_eq!(
        desk.import(),
        json!({"id": 1, "type": "refused", "why": "no history"})
    );

    let desk = Desk {
        refuse: false,
        ..desk
    };
    desk.import();
    assert_eq!(desk.urls(), ["https://a.example/"]);
}

#[test]
fn an_import_cut_short_may_have_imported_something() {
    let desk = Desk::new();
    let long = format!("https://a.example/{}", "x".repeat(4000));
    for minutes in (1..=40).rev() {
        desk.visit(&long, minutes);
    }
    let desk = Desk {
        takes: Cell::new(1),
        ..desk
    };
    assert_eq!(desk.import()["type"], "refused");
    assert_eq!(desk.sent.borrow().len(), 1);

    let found = desk.ask("import_sources");
    assert_eq!(found["imported"], true, "{found}");
    assert_eq!(found["sources"][0]["last_import"], Value::Null);

    desk.ask("remove_imported_history");
    assert_eq!(desk.ask("import_sources")["imported"], false);
}

#[test]
fn what_a_browser_since_deleted_gave_is_still_imported() {
    let desk = Desk::new();
    desk.visit("https://a.example/", 1);
    desk.import();
    std::fs::remove_dir_all(desk.root.path().join(".config/google-chrome")).unwrap();
    assert_eq!(
        desk.ask("import_sources"),
        json!({"id": 1, "type": "import_sources", "imported": true, "sources": []})
    );
}

#[test]
fn removing_what_was_imported_lets_it_be_imported_again() {
    let desk = Desk::new();
    desk.visit("https://a.example/", 1);
    desk.import();
    desk.sent.take();

    assert_eq!(
        desk.ask("remove_imported_history"),
        json!({"id": 1, "type": "deleted"})
    );
    desk.import();
    assert_eq!(desk.urls(), ["https://a.example/"]);
}

#[test]
fn a_source_that_is_not_a_found_profile_is_refused() {
    let desk = Desk::new();
    desk.visit("https://a.example/", 1);
    for source in ["google-chrome/../google-chrome/Default", "/etc/passwd"] {
        let reply = desk.answer(&json!({"id": 1, "type": "import_history", "source": source}));
        assert_eq!(reply["type"], "refused", "{reply}");
    }
}

#[test]
fn without_a_home_there_is_nothing_to_import() {
    let desk = Desk {
        places: None,
        ..Desk::new()
    };
    assert_eq!(desk.ask("import_sources")["type"], "refused");
}

/// A computer with a Chrome profile, and an engine that keeps what it is sent.
struct Desk {
    root: tempfile::TempDir,
    profile: Connection,
    places: Option<ImportPlaces>,
    refuse: bool,
    /// How many more requests' visits the engine takes.
    takes: Cell<usize>,
    sent: RefCell<Vec<Vec<ImportedVisit>>>,
    told: RefCell<Vec<Value>>,
}

impl Desk {
    fn new() -> Self {
        let root = tempfile::tempdir().unwrap();
        let config = root.path().join(".config");
        let directory = config.join("google-chrome/Default");
        std::fs::create_dir_all(&directory).unwrap();
        let profile = Connection::open(directory.join("History")).unwrap();
        // Each statement would otherwise wait for the disk.
        profile.pragma_update(None, "synchronous", false).unwrap();
        profile
            .execute_batch(
                "CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT,
                     hidden INTEGER NOT NULL);
                 CREATE TABLE visits (id INTEGER PRIMARY KEY, url INTEGER NOT NULL,
                     visit_time INTEGER NOT NULL, transition INTEGER NOT NULL);",
            )
            .unwrap();
        Self {
            places: Some(ImportPlaces {
                config,
                home: root.path().to_path_buf(),
                cache: root.path().join(".cache/domicile"),
                record: state(root.path()),
                changing: Mutex::new(()),
            }),
            root,
            profile,
            refuse: false,
            takes: Cell::new(usize::MAX),
            sent: RefCell::default(),
            told: RefCell::default(),
        }
    }

    /// A visit in Chrome, `minutes` ago.
    fn visit(&self, url: &str, minutes: i64) {
        self.profile
            .execute(
                "INSERT INTO urls (url, title, hidden) VALUES (?1, 'A page', 0)",
                [url],
            )
            .unwrap();
        let time = i64::try_from(NOW.as_micros()).unwrap() - minutes * 60_000_000;
        self.profile
            .execute(
                "INSERT INTO visits (url, visit_time, transition) VALUES (?1, ?2, ?3)",
                params![
                    self.profile.last_insert_rowid(),
                    time + EPOCH_FROM_1601,
                    0x3000_0000
                ],
            )
            .unwrap();
    }

    fn import(&self) -> Value {
        self.answer(&json!({
            "id": 1,
            "type": "import_history",
            "source": "google-chrome/Default",
        }))
    }

    fn ask(&self, request: &str) -> Value {
        self.answer(&json!({"id": 1, "type": request}))
    }

    /// The addresses the engine was sent.
    fn urls(&self) -> Vec<String> {
        self.sent
            .take()
            .into_iter()
            .flatten()
            .map(|visit| visit.url)
            .collect()
    }

    fn answer(&self, message: &Value) -> Value {
        answer(
            message,
            &Host {
                ask: &|request| {
                    Ok(match request {
                        _ if self.refuse => Response::Refused {
                            why: "no history".to_string(),
                        },
                        Request::ImportVisits { .. } if self.takes.get() == 0 => {
                            Response::Refused {
                                why: "the disk is full".to_string(),
                            }
                        }
                        Request::ImportVisits { visits } => {
                            self.takes.set(self.takes.get() - 1);
                            self.sent.borrow_mut().push(visits.clone());
                            Response::ImportedVisits {
                                added: u32::try_from(visits.len()).unwrap(),
                            }
                        }
                        Request::RemoveImportedVisits => Response::Deleted,
                        other => panic!("an import never asks {other:?}"),
                    })
                },
                imports: self.places.as_ref(),
                now: &|| SystemTime::UNIX_EPOCH + NOW,
                tell: &|event| {
                    self.told.borrow_mut().push(event_message(event));
                    Ok(())
                },
                read: &|_| panic!("an import reads no settings"),
                read_bytes: &|_| panic!("an import reads no icon"),
                home: None,
                choose_folder: &|| panic!("an import shows no picker"),
                assistant_account: &|| Ok(None),
                sign_out_assistant: &|| Ok(()),
                assistant_keys: &|| Ok(Vec::new()),
                set_assistant_key: &|_, _| Ok(()),
                writable: &|_| panic!("an import writes no settings"),
                write: &|_, _| panic!("an import writes no settings"),
                web_status: None,
                signed_in: None,
                clock: &|| panic!("an import reads no clock"),
                downloads: None,
                icon_dirs: &[],
                system_keyboard: &|| None,
                cursor_dirs: &[],
                setup_pending: None,
                open: &|_| panic!("an import opens nothing"),
                try_shell: &|_| panic!("an import tries no shell"),
                desktops: None,
            },
        )
    }
}

fn state(root: &Path) -> PathBuf {
    root.join(".local/state/domicile/history-imports.json")
}

/// The visit [`Desk::visit`] makes, as the engine is sent it.
fn visit(url: &str, minutes: u32) -> ImportedVisit {
    ImportedVisit {
        url: url.to_string(),
        title: "A page".to_string(),
        time: 1_790_000_000_000.0 - f64::from(minutes) * 60_000.0,
        typed: false,
    }
}
