//! Broken browser profiles: a history is read, or an error says why not.

use std::fs;
use std::path::Path;
use std::time::{Duration, SystemTime};

use domicile_browser_history::{sources, Mark, Snapshot, SnapshotError};
use rusqlite::{params, Connection};
use test_noise::{damaged, each_seed, number, text, Random};

const STATE: &str = r#"{"profile":{"info_cache":{"Default":{"name":"Ada","user_name":"ada@example.com"},"Profile 1":{"name":""}}}}"#;

/// A `History` with some of what no browser writes. SQLite keeps any type in
/// any column.
fn a_history(random: &mut Random, path: &Path) {
    let database = Connection::open(path).expect("a database");
    database
        .pragma_update(None, "synchronous", false)
        .expect("no waiting for the disk");
    let page = random.of(&[512, 1024, 4096]);
    database
        .pragma_update(None, "page_size", page)
        .expect("a page size");
    database
        .execute_batch(
            "CREATE TABLE urls (id INTEGER PRIMARY KEY, url LONGVARCHAR, title LONGVARCHAR, hidden INTEGER);
             CREATE TABLE visits (id INTEGER PRIMARY KEY, url INTEGER, visit_time INTEGER, transition INTEGER);
             CREATE INDEX visits_time_index ON visits (visit_time);
             BEGIN;",
        )
        .expect("the tables");
    for id in 0..random.below(60) as i64 {
        let title = text(random, &["A page".to_string()]);
        let url = format!("https://example.com/{title}");
        let (as_bytes, no_title) = (random.chance(2), random.chance(10));
        match (as_bytes, no_title) {
            (true, _) => database.execute(
                "INSERT INTO urls VALUES (?1, ?2, ?3, 0)",
                params![id, url.as_bytes(), title.as_bytes()],
            ),
            (false, true) => database.execute(
                "INSERT INTO urls VALUES (?1, ?2, NULL, 0)",
                params![id, url],
            ),
            (false, false) => database.execute(
                "INSERT INTO urls VALUES (?1, ?2, ?3, 0)",
                params![id, url, title],
            ),
        }
        .expect("a page");
        let time = match random.chance(10) {
            true => random.whole(),
            false => 13_400_000_000_000_000 + random.whole().clamp(-1 << 40, 1 << 40),
        };
        database
            .execute(
                "INSERT INTO visits VALUES (?1, ?1, ?2, ?3)",
                params![id, time, 0x3000_0001_i64],
            )
            .expect("a visit");
    }
    database.execute_batch("COMMIT").expect("written");
}

/// How many visits `count` profiles gave.
fn imported(seed: u64, count: usize) -> usize {
    let mut random = Random::seeded(seed);
    let directory = tempfile::tempdir().expect("a directory");
    let (home, cache) = (directory.path(), directory.path().join("cache"));
    let profile = home.join("google-chrome/Default");
    fs::create_dir_all(&profile).expect("a profile");
    let history = profile.join("History");
    let mut read = 0;
    for _ in 0..count {
        let _ = fs::remove_file(&history);
        a_history(&mut random, &history);
        if random.chance(60) {
            let whole = fs::read(&history).expect("a history");
            fs::write(&history, damaged(&mut random, &whole)).expect("a broken one");
        }
        if random.chance(10) {
            let journal = damaged(&mut random, b"\xd9\xd5\x05\xf9\x20\xa1\x63\xd7 a journal");
            fs::write(profile.join("History-journal"), journal).expect("a journal");
        }
        fs::write(
            home.join("google-chrome/Local State"),
            damaged(&mut random, STATE.as_bytes()),
        )
        .expect("the browser's state");
        let found = sources(home, home);
        assert_eq!(found.len(), 1, "seed {seed}");
        let since = SystemTime::UNIX_EPOCH + Duration::from_secs(1_000_000_000);
        if let Ok(snapshot) = Snapshot::take(&found[0].history, &cache, since) {
            let after = Mark {
                id: random.whole(),
                time: random.whole(),
            };
            for after in [Mark::default(), after] {
                let _ = snapshot.count(after);
                let _ = snapshot.each(after, |_| {
                    read += 1;
                    Ok::<(), SnapshotError>(())
                });
            }
            let _ = snapshot.newest();
        }
    }
    read
}

#[test]
fn broken_histories_are_read_or_refused() {
    let read = imported(number("SEED", 1), 200);
    assert!(read > 500, "only {read} visits were read");
}

/// Hours of it, by hand: `RUNS=1000 cargo test … -- --ignored`.
#[test]
#[ignore = "long; run by hand"]
fn broken_histories_are_read_or_refused_for_hours() {
    each_seed(|seed| {
        imported(seed, 5000);
    });
}
