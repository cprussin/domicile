//! Watches a config module's directory for edits.
//!
//! The config may import any file near it, so the whole directory is watched,
//! except `node_modules` and dot directories, and so is each file a link in it
//! leads to.

use std::path::{Component, Path, PathBuf};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;

use domicile_config::linked_files;
use notify::{RecursiveMode, Watcher};

use crate::launcher_log;

/// An active watch. Dropping it stops watching.
pub struct Watching {
    _watcher: notify::RecommendedWatcher,
    _links: Arc<Mutex<Links>>,
}

/// The files the links in a directory lead to, and what watches them.
struct Links {
    /// Its own watcher: one that watches a folder by two paths reports its
    /// events by only one.
    watcher: notify::RecommendedWatcher,
    /// Shared with the watcher's callback.
    files: Arc<Mutex<Vec<PathBuf>>>,
    folders: Vec<PathBuf>,
}

impl Links {
    fn new(told: mpsc::Sender<()>) -> notify::Result<Links> {
        let files = Arc::new(Mutex::new(Vec::<PathBuf>::new()));
        let watched = Arc::clone(&files);
        let watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
            if let Ok(event) = event {
                let files = watched.lock().expect("nothing panics holding the files");
                if edits(&event) && event.paths.iter().any(|path| files.contains(path)) {
                    let _ = told.send(());
                }
            }
        })?;
        Ok(Links {
            watcher,
            files,
            folders: Vec::new(),
        })
    }

    /// Watches the files the links in `directory` lead to now. An editor may
    /// save by renaming, which only a watch on the folder hears. A folder that
    /// can't be watched is logged: the config's own directory still is.
    fn follow(&mut self, directory: &Path) {
        let files = linked_from(directory);
        for folder in files.iter().filter_map(|file| file.parent()) {
            if !self.folders.iter().any(|watched| watched == folder) {
                match self.watcher.watch(folder, RecursiveMode::NonRecursive) {
                    Ok(()) => self.folders.push(folder.to_path_buf()),
                    Err(why) => launcher_log::warn(&format!(
                        "edits in {}, which the config links to, go unheard: {why}",
                        folder.display()
                    )),
                }
            }
        }
        *self.files.lock().expect("nothing panics holding the files") = files;
    }
}

/// Every file a link in `directory` leads to, and each link on the way.
fn linked_from(directory: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(directory) else {
        return Vec::new();
    };
    entries
        .filter_map(Result::ok)
        .filter(|entry| matters(directory, &entry.path()))
        .flat_map(|entry| match entry.file_type() {
            Ok(kind) if kind.is_dir() => linked_from(&entry.path()),
            // The link itself is in the directory, which is watched.
            Ok(kind) if kind.is_symlink() => linked_files(&entry.path()).split_off(1),
            _ => Vec::new(),
        })
        .collect()
}

/// Whether `event` changes a file. An access event doesn't, and the watcher
/// itself causes those.
fn edits(event: &notify::Event) -> bool {
    event.kind.is_create() || event.kind.is_modify() || event.kind.is_remove()
}

/// Calls `on_change` after each burst of edits under `directory`, or to a file
/// a link in it leads to, once no edit has happened for `quiet`.
///
/// Debounced because one editor save produces several events.
pub fn watch(
    directory: &Path,
    quiet: Duration,
    on_change: impl Fn() + Send + 'static,
) -> Result<Watching, String> {
    let cannot = |why| format!("cannot watch {}: {why}", directory.display());
    let (told, heard) = mpsc::channel();
    let mut links = Links::new(told.clone()).map_err(cannot)?;
    let watched = directory.to_path_buf();
    let mut watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
        if let Ok(event) = event {
            if edits(&event) && event.paths.iter().any(|path| matters(&watched, path)) {
                // The receiving thread runs as long as the watcher, so a
                // failed send can be ignored.
                let _ = told.send(());
            }
        }
    })
    .map_err(cannot)?;
    watcher
        .watch(directory, RecursiveMode::Recursive)
        .map_err(cannot)?;
    links.follow(directory);
    let links = Arc::new(Mutex::new(links));
    // The links' watcher holds a sender, so a thread that kept it would never
    // hear the last one go.
    let following = Arc::downgrade(&links);
    let directory = directory.to_path_buf();
    std::thread::spawn(move || {
        while heard.recv().is_ok() {
            while heard.recv_timeout(quiet).is_ok() {}
            // Before the call, which then misses no edit after it.
            if let Some(links) = following.upgrade() {
                links
                    .lock()
                    .expect("nothing panics holding the links")
                    .follow(&directory);
            }
            on_change();
        }
    });
    Ok(Watching {
        _watcher: watcher,
        _links: links,
    })
}

/// Whether a change at `path` is a user edit: not under `node_modules` or a
/// dot directory.
///
/// Only the part below `directory` is checked, so the config may itself live
/// in a dot directory.
pub fn matters(directory: &Path, path: &Path) -> bool {
    let under = path.strip_prefix(directory).unwrap_or(path);
    !under.components().any(|component| match component {
        Component::Normal(name) => {
            name == "node_modules" || name.to_string_lossy().starts_with('.')
        }
        _ => false,
    })
}
