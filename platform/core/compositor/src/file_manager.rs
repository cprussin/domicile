//! `org.freedesktop.FileManager1`: applications asking to show files in their
//! folder, such as a browser's "Show in folder".
//!
//! Files answers through `domicile open --in-folder`. A desk whose user opens
//! folders in another app leaves the name to that app.

use std::thread;

use tracing::debug;
use zbus::connection::Builder;

const NAME: &str = "org.freedesktop.FileManager1";
const PATH: &str = "/org/freedesktop/FileManager1";

/// Starts a command as the desktop does.
type Launch = Box<dyn Fn(&[String]) + Send + Sync>;

/// Serves the file manager, showing files through `launch`. A desk
/// `in_a_window` queues behind its host; see [`crate::bus_names`].
///
/// Returns once the thread is spawned, so startup does not wait on the bus.
pub fn serve(in_a_window: bool, launch: Launch) {
    thread::spawn(move || {
        if let Err(why) = answer(launch, in_a_window) {
            tracing::error!(
                %why,
                "the file manager is not being served; an app's \"Show in folder\" \
                 may do nothing"
            );
        }
    });
}

fn answer(launch: Launch, in_a_window: bool) -> zbus::Result<()> {
    let connection = zbus::block_on(
        Builder::session()
            .serve_at(PATH, FileManager { launch })
            .build(),
    )?;
    crate::bus_names::take(&connection, NAME, in_a_window)?;
    debug!("this desktop is the file manager");
    // The connection serves while it lives, which is as long as the desktop.
    loop {
        thread::park();
    }
}

struct FileManager {
    launch: Launch,
}

#[zbus::interface(name = "org.freedesktop.FileManager1")]
impl FileManager {
    /// Opens each folder in `uris`.
    fn show_folders(&self, uris: Vec<String>, _startup_id: String) {
        for uri in uris {
            self.open(&[&uri]);
        }
    }

    /// Shows the files and folders at `uris` in their folders.
    fn show_items(&self, uris: Vec<String>, _startup_id: String) {
        for uri in one_per_folder(&uris) {
            self.open(&["--in-folder", uri]);
        }
    }

    /// Files' preview shows what a properties window would.
    fn show_item_properties(&self, uris: Vec<String>, startup_id: String) {
        self.show_items(uris, startup_id);
    }
}

impl FileManager {
    fn open(&self, with: &[&str]) {
        let command: Vec<String> = ["domicile", "open"]
            .iter()
            .chain(with)
            .map(ToString::to_string)
            .collect();
        (self.launch)(&command);
    }
}

/// The first of `uris` in each folder. A Files window opens with one thing
/// picked, and the rest of its folder is beside it.
fn one_per_folder(uris: &[String]) -> Vec<&str> {
    let mut folders = Vec::new();
    uris.iter()
        .filter(|uri| {
            let folder = folder_of(uri);
            let first = !folders.contains(&folder);
            folders.push(folder);
            first
        })
        .map(String::as_str)
        .collect()
}

fn folder_of(uri: &str) -> &str {
    uri.trim_end_matches('/')
        .rsplit_once('/')
        .map_or(uri, |(folder, _)| folder)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn files_of_one_folder_open_one_window() {
        let uris = ["file:///a/b", "file:///a/c/", "file:///d/e", "file:///a/f"].map(String::from);
        assert_eq!(one_per_folder(&uris), ["file:///a/b", "file:///d/e"]);
    }
}
