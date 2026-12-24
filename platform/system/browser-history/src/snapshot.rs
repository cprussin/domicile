//! Reads a browser's `History` database from a private copy.
//!
//! A running browser holds its database locked, so it can't be opened in
//! place. The copy takes the journal along, and SQLite rolls back what the
//! browser hadn't committed.

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use rusqlite::{named_params, Connection, OpenFlags};

use crate::regular_file;

/// Microseconds from 1601, which Chromium counts from, to the Unix epoch.
const EPOCH_FROM_1601: i64 = 11_644_473_600_000_000;

/// How often to try for a copy the browser wrote nothing during. It commits
/// every ten seconds, so a second try is rare.
const TRIES: u32 = 10;
const BETWEEN_TRIES: Duration = Duration::from_millis(200);

/// The files that make up the database, by what follows its name.
const FILES: [&str; 3] = ["", "-journal", "-wal"];

/// Which visits an import takes: those its user sees in the browser's own
/// history page (whole page loads that ended a redirect chain), on the web,
/// since `:since`, and past `:id` or `:time`. A visit synced late has an old
/// time and a new id. In a profile made afresh, ids start over but times don't.
/// An address this long is data and not a page.
const WANTED: &str = "FROM visits JOIN urls ON urls.id = visits.url
    WHERE urls.hidden = 0
      AND visits.transition & 0x20000000 != 0
      AND visits.transition & 0xff NOT IN (3, 4, 10)
      AND (urls.url LIKE 'http:%' OR urls.url LIKE 'https:%')
      AND length(CAST(urls.url AS BLOB)) <= 8192
      AND visits.visit_time >= :since
      AND (visits.id > :id OR visits.visit_time > :time)";

/// The core transition type of an address the user typed.
const TYPED: i64 = 1;

/// One visit to a page.
#[derive(Debug, Clone, PartialEq)]
pub struct Visit {
    pub url: String,
    /// At most 1024 characters of it.
    pub title: String,
    /// Milliseconds since the Unix epoch, fractional to the microsecond.
    pub time: f64,
    /// Whether the user typed the address.
    pub typed: bool,
}

/// How far into a history an import got, so the next takes only what is new.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Mark {
    /// The newest visit's id.
    pub id: i64,
    /// The latest visit's time, as Chromium counts it.
    pub time: i64,
}

/// Why a history couldn't be read.
#[derive(Debug, thiserror::Error)]
pub enum SnapshotError {
    #[error("cannot copy {path}: {why}")]
    Copy { path: PathBuf, why: std::io::Error },
    #[error("{path} kept changing while it was copied; try again in a moment")]
    Busy { path: PathBuf },
    #[error("{path} is not a browser's history")]
    Foreign { path: PathBuf },
    #[error("cannot read the history: {0}")]
    Read(#[from] rusqlite::Error),
}

/// A browser's history as it stood when this was taken.
#[derive(Debug)]
pub struct Snapshot {
    database: Connection,
    since: i64,
}

impl Snapshot {
    /// Copies the database at `history` and opens the copy, for visits made
    /// after `since`.
    ///
    /// The copy is made in `cache` and deleted once it is open, so a process
    /// that is killed leaves no history behind.
    pub fn take(history: &Path, cache: &Path, since: SystemTime) -> Result<Self, SnapshotError> {
        let copying = |path: &Path| {
            let path = path.to_path_buf();
            move |why| SnapshotError::Copy { path, why }
        };
        std::fs::create_dir_all(cache).map_err(copying(cache))?;
        let directory = tempfile::Builder::new()
            .prefix("history-import-")
            .tempdir_in(cache)
            .map_err(copying(cache))?;
        let copy = directory.path().join("History");
        copy_unchanged(history, &copy)?;
        let database = Connection::open_with_flags(
            &copy,
            // Writable, to roll back what the browser hadn't committed.
            OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )?;
        // The browser's schema can't run functions, and what a sort spills
        // stays out of the temporary directory.
        database.pragma_update(None, "trusted_schema", false)?;
        database.pragma_update(None, "temp_store", "MEMORY")?;
        // The first read rolls back, and opens every file it needs. A view in
        // place of a table could have no end.
        let tables: u32 = database.query_row(
            "SELECT count(*) FROM sqlite_schema
             WHERE type = 'table' AND name IN ('urls', 'visits')
               AND sql NOT LIKE 'CREATE VIRTUAL%'",
            [],
            |row| row.get(0),
        )?;
        if tables != 2 {
            return Err(SnapshotError::Foreign {
                path: history.to_path_buf(),
            });
        }
        directory.close().map_err(copying(&copy))?;
        Ok(Self {
            database,
            since: chromium_time(since),
        })
    }

    /// Where an import that takes everything here ends.
    pub fn newest(&self) -> Result<Mark, SnapshotError> {
        Ok(self.database.query_row(
            "SELECT ifnull(max(id), 0), ifnull(max(visit_time), 0) FROM visits",
            [],
            |row| {
                Ok(Mark {
                    id: row.get(0)?,
                    time: row.get(1)?,
                })
            },
        )?)
    }

    /// How many visits [`Snapshot::each`] gives.
    pub fn count(&self, after: Mark) -> Result<u32, SnapshotError> {
        Ok(self.database.query_row(
            &format!("SELECT count(*) {WANTED}"),
            named_params! { ":since": self.since, ":id": after.id, ":time": after.time },
            |row| row.get(0),
        )?)
    }

    /// Gives `visit` each visit made after `after`, oldest first, until it
    /// fails.
    pub fn each<E: From<SnapshotError>>(
        &self,
        after: Mark,
        mut visit: impl FnMut(Visit) -> Result<(), E>,
    ) -> Result<(), E> {
        let read = |why| E::from(SnapshotError::Read(why));
        let mut statement = self
            .database
            .prepare(&format!(
                "SELECT urls.url, substr(ifnull(urls.title, ''), 1, 1024),
                        visits.visit_time, visits.transition & 0xff
                 {WANTED} ORDER BY visits.visit_time, visits.id"
            ))
            .map_err(read)?;
        let mut rows = statement
            .query(named_params! { ":since": self.since, ":id": after.id, ":time": after.time })
            .map_err(read)?;
        while let Some(row) = rows.next().map_err(read)? {
            visit(visit_of(row).map_err(read)?)?;
        }
        Ok(())
    }
}

fn visit_of(row: &rusqlite::Row) -> rusqlite::Result<Visit> {
    let time: i64 = row.get(2)?;
    Ok(Visit {
        url: row.get(0)?,
        title: row.get(1)?,
        time: (time - EPOCH_FROM_1601) as f64 / 1000.0,
        typed: row.get::<_, i64>(3)? == TYPED,
    })
}

/// Microseconds since 1601.
fn chromium_time(time: SystemTime) -> i64 {
    let since_epoch = time
        .duration_since(SystemTime::UNIX_EPOCH)
        .expect("the clock is past 1970");
    i64::try_from(since_epoch.as_micros()).expect("the year fits") + EPOCH_FROM_1601
}

/// Copies the database's files to `to`, again while one changes under it.
fn copy_unchanged(from: &Path, to: &Path) -> Result<(), SnapshotError> {
    for attempt in 0..TRIES {
        if attempt > 0 {
            std::thread::sleep(BETWEEN_TRIES);
        }
        let before = states(from)?;
        for file in FILES {
            copy_if_there(&beside(from, file), &beside(to, file))?;
        }
        if states(from)? == before {
            return Ok(());
        }
    }
    Err(SnapshotError::Busy {
        path: from.to_path_buf(),
    })
}

/// The size and time of each of the database's files, `None` for one it
/// doesn't have.
fn states(database: &Path) -> Result<Vec<Option<(u64, SystemTime)>>, SnapshotError> {
    FILES
        .iter()
        .map(|file| {
            let path = beside(database, file);
            if_there(std::fs::metadata(&path))
                .and_then(|about| {
                    about
                        .map(|about| Ok((about.len(), about.modified()?)))
                        .transpose()
                })
                .map_err(|why| SnapshotError::Copy { path, why })
        })
        .collect()
}

fn copy(from: &Path, to: &Path) -> std::io::Result<u64> {
    regular_file::check(from)?;
    std::fs::copy(from, to)
}

/// Copies `from` over `to`, or removes `to` when there is no `from`: an
/// earlier try's journal would roll back this one's database.
fn copy_if_there(from: &Path, to: &Path) -> Result<(), SnapshotError> {
    if_there(copy(from, to))
        .and_then(|copied| match copied {
            Some(_) => Ok(()),
            None => if_there(std::fs::remove_file(to)).map(|_| ()),
        })
        .map_err(|why| SnapshotError::Copy {
            path: from.to_path_buf(),
            why,
        })
}

/// `None` for a file that isn't there.
fn if_there<T>(result: std::io::Result<T>) -> std::io::Result<Option<T>> {
    match result {
        Ok(value) => Ok(Some(value)),
        Err(why) if why.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(why) => Err(why),
    }
}

fn beside(database: &Path, suffix: &str) -> PathBuf {
    let mut path = database.as_os_str().to_owned();
    path.push(suffix);
    PathBuf::from(path)
}
