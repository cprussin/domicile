//! Reads made-up browser profiles.

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use domicile_browser_history::{sources, Mark, Snapshot, SnapshotError, Visit};
use rusqlite::{params, Connection};

const EPOCH_FROM_1601: i64 = 11_644_473_600_000_000;
/// A visit's transition when it is a whole redirect chain.
const WHOLE: i64 = 0x3000_0000;
const LINK: i64 = WHOLE;
const TYPED: i64 = WHOLE | 1;

/// The columns of Chrome's tables the import reads.
const SCHEMA: &str = "
    CREATE TABLE urls (id INTEGER PRIMARY KEY AUTOINCREMENT, url LONGVARCHAR,
        title LONGVARCHAR, hidden INTEGER DEFAULT 0 NOT NULL);
    CREATE TABLE visits (id INTEGER PRIMARY KEY AUTOINCREMENT, url INTEGER NOT NULL,
        visit_time INTEGER NOT NULL, transition INTEGER DEFAULT 0 NOT NULL);
    CREATE INDEX visits_time_index ON visits (visit_time);";

/// A browser's profile directory with a history.
struct Profile {
    directory: PathBuf,
    database: Connection,
}

impl Profile {
    fn new(directory: &Path) -> Self {
        std::fs::create_dir_all(directory).unwrap();
        let database = Connection::open(directory.join("History")).unwrap();
        // Each statement would otherwise wait for the disk.
        database.pragma_update(None, "synchronous", false).unwrap();
        database.execute_batch(SCHEMA).unwrap();
        Self {
            directory: directory.to_path_buf(),
            database,
        }
    }

    /// A visit `minutes` after [`start`].
    fn visit(&self, url: &str, minutes: i64, transition: i64) {
        self.database
            .execute(
                "INSERT INTO urls (url, title) SELECT ?1, 'Page ' || ?1
                 WHERE NOT EXISTS (SELECT 1 FROM urls WHERE url = ?1)",
                [url],
            )
            .unwrap();
        self.database
            .execute(
                "INSERT INTO visits (url, visit_time, transition)
                 SELECT id, ?2, ?3 FROM urls WHERE url = ?1",
                params![url, at(minutes), transition],
            )
            .unwrap();
    }

    fn snapshot(&self, cache: &Path) -> Snapshot {
        Snapshot::take(&self.directory.join("History"), cache, start()).unwrap()
    }
}

fn start() -> SystemTime {
    SystemTime::UNIX_EPOCH + Duration::from_secs(1_790_000_000)
}

/// `minutes` after [`start`], as Chromium counts, and one microsecond more.
fn at(minutes: i64) -> i64 {
    EPOCH_FROM_1601 + (1_790_000_000 + minutes * 60) * 1_000_000 + 1
}

fn visits(snapshot: &Snapshot, after: Mark) -> Vec<Visit> {
    let mut all = Vec::new();
    snapshot
        .each(after, |visit| {
            all.push(visit);
            Ok::<(), SnapshotError>(())
        })
        .unwrap();
    assert_eq!(snapshot.count(after).unwrap() as usize, all.len());
    all
}

fn urls(snapshot: &Snapshot, after: Mark) -> Vec<String> {
    visits(snapshot, after)
        .into_iter()
        .map(|visit| visit.url)
        .collect()
}

fn scratch() -> (tempfile::TempDir, PathBuf, PathBuf) {
    let root = tempfile::tempdir().unwrap();
    let profile = root.path().join("profile");
    let cache = root.path().join("cache");
    (root, profile, cache)
}

#[test]
fn finds_each_browsers_profiles_with_a_history() {
    let home = tempfile::tempdir().unwrap();
    let config = home.path().join(".config");
    let chrome = config.join("google-chrome");
    Profile::new(&chrome.join("Default"));
    Profile::new(&chrome.join("Profile 1"));
    Profile::new(&chrome.join("Guest Profile"));
    std::fs::create_dir_all(chrome.join("Crashpad")).unwrap();
    std::fs::write(
        chrome.join("Local State"),
        r#"{"profile":{"info_cache":{
            "Default":{"name":"Personal","user_name":"sam@example.com"},
            "Profile 1":{"name":"Work","user_name":""}}}}"#,
    )
    .unwrap();
    let flatpak = ".var/app/com.brave.Browser/config/BraveSoftware/Brave-Browser";
    Profile::new(&home.path().join(flatpak).join("Default"));

    let found: Vec<_> = sources(&config, home.path())
        .into_iter()
        .map(|source| (source.id, source.browser, source.profile, source.account))
        .collect();
    assert_eq!(
        found,
        [
            (
                "google-chrome/Default".to_string(),
                "Google Chrome",
                "Personal".to_string(),
                Some("sam@example.com".to_string())
            ),
            (
                "google-chrome/Profile 1".to_string(),
                "Google Chrome",
                "Work".to_string(),
                None
            ),
            // No `Local State` names it.
            (
                format!("{flatpak}/Default"),
                "Brave",
                "Default".to_string(),
                None
            ),
        ]
    );
}

#[test]
fn reads_visits_oldest_first_with_their_times_and_titles() {
    let (_root, profile, cache) = scratch();
    let chrome = Profile::new(&profile);
    chrome.visit("https://b.test/", 2, LINK);
    chrome.visit("https://a.test/", 1, TYPED);
    let snapshot = chrome.snapshot(&cache);
    assert_eq!(
        visits(&snapshot, Mark::default()),
        [
            Visit {
                url: "https://a.test/".to_string(),
                title: "Page https://a.test/".to_string(),
                time: 1_790_000_060_000.001,
                typed: true,
            },
            Visit {
                url: "https://b.test/".to_string(),
                title: "Page https://b.test/".to_string(),
                time: 1_790_000_120_000.001,
                typed: false,
            },
        ]
    );
}

#[test]
fn leaves_out_what_the_browsers_history_page_does() {
    let (_root, profile, cache) = scratch();
    let chrome = Profile::new(&profile);
    chrome.visit("https://kept.test/", 1, LINK);
    chrome.visit("https://redirects.test/", 2, 0x1000_0000);
    // The end of a server redirect, whose qualifier makes the number negative.
    chrome.visit(
        "https://redirected.test/",
        3,
        i64::from(0xA000_0000_u32 as i32),
    );
    chrome.visit("https://frame.test/", 4, WHOLE | 3);
    chrome.visit("https://clicked-frame.test/", 5, WHOLE | 4);
    chrome.visit("https://keyword.test/", 6, WHOLE | 10);
    chrome.visit("chrome://settings/", 7, LINK);
    chrome.visit("chrome-extension://abc/popup.html", 8, LINK);
    chrome.visit("file:///home/sam/notes.html", 9, LINK);
    chrome.visit(&format!("https://long.test/{}", "a".repeat(9000)), 10, LINK);
    chrome.visit("https://too-old.test/", -1, LINK);
    chrome.visit("https://hidden.test/", 11, LINK);
    chrome
        .database
        .execute(
            "UPDATE urls SET hidden = 1 WHERE url = 'https://hidden.test/'",
            [],
        )
        .unwrap();
    assert_eq!(
        urls(&chrome.snapshot(&cache), Mark::default()),
        ["https://kept.test/", "https://redirected.test/"]
    );
}

#[test]
fn takes_only_what_came_after_the_last_import() {
    let (_root, profile, cache) = scratch();
    let chrome = Profile::new(&profile);
    chrome.visit("https://first.test/", 10, LINK);
    let mark = chrome.snapshot(&cache).newest().unwrap();
    assert_eq!(
        mark,
        Mark {
            id: 1,
            time: at(10)
        }
    );
    assert!(urls(&chrome.snapshot(&cache), mark).is_empty());

    chrome.visit("https://new.test/", 20, LINK);
    // Made on another device before the import, and synced after it.
    chrome.visit("https://synced-late.test/", 5, LINK);
    assert_eq!(
        urls(&chrome.snapshot(&cache), mark),
        ["https://synced-late.test/", "https://new.test/"]
    );
}

#[test]
fn takes_later_visits_of_a_profile_made_afresh() {
    let (_root, profile, cache) = scratch();
    let chrome = Profile::new(&profile);
    chrome.visit("https://new.test/", 20, LINK);
    let mark = Mark {
        id: 5000,
        time: at(10),
    };
    assert_eq!(urls(&chrome.snapshot(&cache), mark), ["https://new.test/"]);
}

#[test]
fn reads_the_history_of_a_running_browser() {
    for journal in ["TRUNCATE", "WAL"] {
        let (_root, profile, cache) = scratch();
        let chrome = Profile::new(&profile);
        // As Chromium opens it, with a cache small enough that an open
        // transaction reaches the disk.
        chrome
            .database
            .execute_batch(&format!(
                "PRAGMA locking_mode = EXCLUSIVE; PRAGMA journal_mode = {journal};
                 PRAGMA cache_size = 10;"
            ))
            .unwrap();
        chrome.visit("https://committed.test/", 1, LINK);
        chrome.database.execute_batch("BEGIN IMMEDIATE").unwrap();
        for page in 0..2000 {
            chrome.visit(&format!("https://uncommitted.test/{page}"), 2, LINK);
        }
        let other = Connection::open(profile.join("History")).unwrap();
        other.busy_timeout(Duration::ZERO).unwrap();
        let locked = other.query_row("SELECT count(*) FROM visits", [], |_| Ok(()));
        assert!(locked.is_err(), "{journal}: the browser holds no lock");

        let snapshot = chrome.snapshot(&cache);
        assert_eq!(
            urls(&snapshot, Mark::default()),
            ["https://committed.test/"],
            "{journal}"
        );
        // The browser goes on undisturbed.
        chrome.database.execute_batch("COMMIT").unwrap();
        assert_eq!(
            urls(&chrome.snapshot(&cache), Mark::default()).len(),
            2001,
            "{journal}"
        );
    }
}

#[test]
fn leaves_no_copy_behind() {
    let (_root, profile, cache) = scratch();
    let chrome = Profile::new(&profile);
    chrome.visit("https://a.test/", 1, LINK);
    let snapshot = chrome.snapshot(&cache);
    assert_eq!(std::fs::read_dir(&cache).unwrap().count(), 0);
    assert_eq!(urls(&snapshot, Mark::default()).len(), 1);
}

#[test]
fn says_why_it_cannot_read_a_history() {
    let (_root, profile, cache) = scratch();
    std::fs::create_dir_all(&profile).unwrap();
    std::fs::write(profile.join("History"), "not a database, by any means").unwrap();
    let why = Snapshot::take(&profile.join("History"), &cache, start()).unwrap_err();
    assert_eq!(
        why.to_string(),
        "cannot read the history: file is not a database"
    );
    assert_eq!(std::fs::read_dir(&cache).unwrap().count(), 0);

    let why = Snapshot::take(&profile.join("Gone"), &cache, start()).unwrap_err();
    assert!(
        why.to_string().contains("unable to open database file"),
        "{why}"
    );
}

#[test]
fn a_profiles_pipes_are_not_waited_on() {
    let home = tempfile::tempdir().unwrap();
    let browser = home.path().join("google-chrome");
    let profile = Profile::new(&browser.join("Default"));
    profile.visit("https://a.example/", 0, LINK);
    pipe(&browser.join("Local State"));
    let found = sources(home.path(), home.path());
    assert_eq!(found[0].profile, "Default");

    pipe(&profile.directory.join("History-wal"));
    let taken = Snapshot::take(&found[0].history, &home.path().join("cache"), start());
    assert!(matches!(taken, Err(SnapshotError::Copy { .. })));
}

#[test]
fn a_history_whose_visits_are_no_table_is_refused() {
    let home = tempfile::tempdir().unwrap();
    let history = home.path().join("History");
    Connection::open(&history)
        .unwrap()
        .execute_batch(
            "CREATE TABLE urls (id INTEGER PRIMARY KEY, url, title, hidden);
             CREATE VIEW visits AS
                 WITH RECURSIVE count (id) AS (SELECT 1 UNION ALL SELECT id + 1 FROM count)
                 SELECT id, 1 AS url, 0 AS visit_time, 0 AS transition FROM count;",
        )
        .unwrap();
    let taken = Snapshot::take(&history, &home.path().join("cache"), start());
    assert!(matches!(taken, Err(SnapshotError::Foreign { .. })));
}

fn pipe(path: &Path) {
    let made = std::process::Command::new("mkfifo").arg(path).status();
    assert!(made.unwrap().success());
}
