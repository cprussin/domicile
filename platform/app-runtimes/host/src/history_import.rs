//! Copies another browser's history into the desktop's.
//!
//! How far each profile's import got is kept in [`ImportPlaces::record`], so
//! importing again takes only what is new, and what the user deleted since
//! stays deleted.

use std::collections::BTreeMap;
use std::io::Write as _;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime};

use domicile_browser_history::{sources, Mark, Snapshot, SnapshotError, Source, Visit};
use domicile_control::history::ImportedVisit;
use domicile_control::{Request, Response};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::{refusal_or_surprise, AppEvent, Host};

/// How far back an import goes: as far as the engine keeps history.
const KEPT: Duration = Duration::from_secs(90 * 24 * 60 * 60);

/// The most JSON one request's visits take. The engine reads a request of up
/// to 64 KiB (`kMaxRequestSize`), and one visit is up to 16 KiB: an 8 KiB
/// address and 1024 characters of title.
const MOST_A_REQUEST_HOLDS: usize = 44 * 1024;

/// Where an import looks and what it writes.
#[derive(Debug)]
pub struct ImportPlaces {
    /// The config home, where most browsers keep their profiles.
    pub config: PathBuf,
    /// The home directory, where Flatpak and Snap keep theirs.
    pub home: PathBuf,
    /// Where a history is copied to while it is read.
    pub cache: PathBuf,
    /// The file that says how far each import got.
    pub record: PathBuf,
    /// Held while an import or a removal changes the history and `record`.
    pub changing: Mutex<()>,
}

/// A profile whose history can be imported.
#[derive(Serialize, JsonSchema)]
pub(crate) struct ImportSource {
    id: String,
    /// The browser's name, such as `Google Chrome`.
    from: String,
    profile: String,
    /// The account signed in to the profile.
    account: Option<String>,
    /// When it was last imported, in milliseconds since the epoch.
    last_import: Option<f64>,
}

/// How far each profile's import got, by its id: none for one that began and
/// never finished, which may have imported some visits.
type Record = BTreeMap<String, Option<Imported>>;

/// How far an import got.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
struct Imported {
    /// The newest visit's id in the browser's own database.
    id: i64,
    /// The latest visit's time, as the browser counts it.
    time: i64,
    /// When the import finished, in milliseconds since the epoch.
    at: f64,
}

/// The profiles found, each with its last import, and whether the history may
/// hold any visit that was imported, from these or a browser since deleted.
pub(crate) fn import_sources(host: &Host) -> Result<(Vec<ImportSource>, bool), String> {
    let places = places(host)?;
    let record = read_record(&places.record)?;
    let found = sources(&places.config, &places.home)
        .into_iter()
        .map(
            |Source {
                 id,
                 browser,
                 profile,
                 account,
                 ..
             }| ImportSource {
                last_import: finished(&record, &id).map(|imported| imported.at),
                from: browser.to_string(),
                id,
                profile,
                account,
            },
        )
        .collect();
    Ok((found, !record.is_empty()))
}

/// Imports the history of the profile `id` names, telling the app how far it
/// has got. Gives how many visits the engine didn't have.
pub(crate) fn import_history(id: &str, host: &Host) -> Result<u32, String> {
    let places = places(host)?;
    let _changing = changing(places);
    // The page names a profile and never a path, so it can't have the host
    // read any other file.
    let source = sources(&places.config, &places.home)
        .into_iter()
        .find(|source| source.id == id)
        .ok_or_else(|| format!("{id} is not a browser profile with a history"))?;
    let mut record = read_record(&places.record)?;
    let after = finished(&record, id).map_or(Mark::default(), |imported| Mark {
        id: imported.id,
        time: imported.time,
    });

    let now = (host.now)();
    let snapshot = Snapshot::take(&source.history, &places.cache, now - KEPT)
        .map_err(|why| why.to_string())?;
    let newest = snapshot.newest().map_err(|why| why.to_string())?;
    if !record.contains_key(id) {
        // Before any visit goes, as this may end at any time.
        record.insert(source.id.clone(), None);
        write_record(&places.record, &record)?;
    }
    let added = copy_visits(&snapshot, after, host)?;

    record.insert(
        source.id,
        Some(Imported {
            id: newest.id,
            time: newest.time,
            at: milliseconds(now),
        }),
    );
    write_record(&places.record, &record)?;
    Ok(added)
}

/// Deletes every imported visit, so an import starts over.
pub(crate) fn remove_imported_history(host: &Host) -> Result<(), String> {
    let places = places(host)?;
    let _changing = changing(places);
    match (host.ask)(&Request::RemoveImportedVisits)? {
        Response::Deleted => write_record(&places.record, &Record::new()),
        other => Err(refusal_or_surprise(other)),
    }
}

fn places<'a>(host: &'a Host) -> Result<&'a ImportPlaces, String> {
    host.imports
        .ok_or_else(|| "there is no home directory to find browsers in".to_string())
}

/// Waits for the import or removal under way, and holds off the next.
fn changing(places: &ImportPlaces) -> MutexGuard<'_, ()> {
    places.changing.lock().expect("no import or removal panics")
}

/// The last finished import of the profile `id` names.
fn finished(record: &Record, id: &str) -> Option<Imported> {
    record.get(id).copied().flatten()
}

/// Why visits stopped being copied.
enum CopyError {
    Snapshot(SnapshotError),
    Desktop(String),
}

impl From<SnapshotError> for CopyError {
    fn from(why: SnapshotError) -> Self {
        Self::Snapshot(why)
    }
}

/// Sends the engine each visit past `after`, a request's worth at a time.
fn copy_visits(snapshot: &Snapshot, after: Mark, host: &Host) -> Result<u32, String> {
    let total = snapshot.count(after).map_err(|why| why.to_string())?;
    (host.tell)(&AppEvent::ImportProgress { done: 0, total })?;

    let mut added = 0;
    let mut done = 0;
    let mut batch = Vec::new();
    let mut size = 0;
    let mut send = |batch: Vec<ImportedVisit>| {
        done += u32::try_from(batch.len()).expect("a request's visits are few");
        added += import_visits(batch, host)?;
        (host.tell)(&AppEvent::ImportProgress { done, total })
    };
    snapshot
        .each(after, |visit| {
            let visit = imported(visit);
            let length = serde_json::to_string(&visit)
                .expect("a visit is JSON")
                .len()
                + ",".len();
            if size + length > MOST_A_REQUEST_HOLDS {
                size = 0;
                send(std::mem::take(&mut batch)).map_err(CopyError::Desktop)?;
            }
            size += length;
            batch.push(visit);
            Ok(())
        })
        .map_err(|why| match why {
            CopyError::Snapshot(why) => why.to_string(),
            CopyError::Desktop(why) => why,
        })?;
    if !batch.is_empty() {
        send(batch)?;
    }
    Ok(added)
}

fn import_visits(visits: Vec<ImportedVisit>, host: &Host) -> Result<u32, String> {
    match (host.ask)(&Request::ImportVisits { visits })? {
        Response::ImportedVisits { added } => Ok(added),
        other => Err(refusal_or_surprise(other)),
    }
}

fn imported(
    Visit {
        url,
        title,
        time,
        typed,
    }: Visit,
) -> ImportedVisit {
    ImportedVisit {
        url,
        title,
        time,
        typed,
    }
}

fn milliseconds(time: SystemTime) -> f64 {
    time.duration_since(SystemTime::UNIX_EPOCH)
        .expect("the clock is past 1970")
        .as_secs_f64()
        * 1000.0
}

/// The record at `path`. Empty before the first import.
fn read_record(path: &Path) -> Result<Record, String> {
    let cannot = |why: &dyn std::fmt::Display| format!("cannot read {}: {why}", path.display());
    match std::fs::read(path) {
        Ok(text) => serde_json::from_slice(&text).map_err(|why| cannot(&why)),
        Err(why) if why.kind() == std::io::ErrorKind::NotFound => Ok(Record::new()),
        Err(why) => Err(cannot(&why)),
    }
}

/// Replaces the record whole, so a full disk leaves the old one.
fn write_record(path: &Path, record: &Record) -> Result<(), String> {
    let directory = path.parent().expect("the record is in a directory");
    let text = serde_json::to_vec(record).expect("the record is JSON");
    std::fs::create_dir_all(directory)
        .and_then(|()| tempfile::NamedTempFile::new_in(directory))
        .and_then(|mut fresh| {
            fresh.write_all(&text)?;
            fresh.persist(path).map_err(|why| why.error)
        })
        .map(|_| ())
        .map_err(|why| format!("cannot write {}: {why}", path.display()))
}
