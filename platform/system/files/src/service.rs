//! Answers the app, each request on its own thread.

use std::collections::HashMap;
use std::io::{Read, Result, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread::scope;
use std::time::{Duration, Instant};

use domicile_control::framed_json::{read_message, write_message};
use rustix::process::getuid;
use serde_json::Value;

use crate::listing::{list, Listing};
use crate::mounts::mounts;
use crate::rename::rename;
use crate::transfer::{transfer, Manner, Transferred};
use crate::trash::{device_of, InTheTrash, Trashes};
use crate::trouble::FilesError;
use crate::wire::{Clash, FilesEvent, FilesReply, FilesRequest, Move};

/// How often the app hears how far a copy is.
const TOLD_EVERY: Duration = Duration::from_millis(100);

/// Answers every request `input` holds, then waits for those under way.
///
/// `home_trash` is `$XDG_DATA_HOME/Trash`.
pub fn serve(
    home_trash: &Path,
    input: &mut impl Read,
    output: &mut (impl Write + Send),
) -> Result<()> {
    let app = App {
        output: Mutex::new(output),
        lost: Mutex::new(Ok(())),
    };
    let transfers = Transfers::default();
    scope(|requests| -> Result<()> {
        while let Some(message) = read_message(input)? {
            let id = message["id"].as_u64().unwrap_or(0);
            let request = serde_json::from_value(message);
            // Known before the next request is read, which can cancel it.
            let stop = matches!(
                request,
                Ok(FilesRequest::Move { .. } | FilesRequest::Copy { .. })
            )
            .then(|| transfers.begin(id));
            let service = Service {
                app: &app,
                home_trash,
                id,
                stop: stop.unwrap_or_default(),
                transfers: &transfers,
            };
            requests.spawn(move || {
                let reply = request
                    .map_err(|why| FilesError::Unread(why.to_string()))
                    .and_then(|request| service.carry_out(request))
                    .unwrap_or_else(|why| FilesReply::Refused {
                        trouble: why.trouble(),
                        why: why.to_string(),
                    });
                service.transfers.end(id);
                let mut reply = serde_json::to_value(reply).expect("a reply is JSON");
                reply["id"] = id.into();
                service.app.say(&reply);
            });
        }
        Ok(())
    })?;
    app.lost.into_inner().expect("no thread panics holding it")
}

/// The app, as every request's thread speaks to it.
struct App<Output> {
    output: Mutex<Output>,
    /// Why it could not be spoken to, if it could not.
    lost: Mutex<Result<()>>,
}

impl<Output: Write> App<Output> {
    fn say(&self, message: &Value) {
        let sent = write_message(&mut *self.output.lock().expect("no writer panics"), message);
        if sent.is_err() {
            *self.lost.lock().expect("no thread panics holding it") = sent;
        }
    }
}

/// The moves and copies under way, and whether each should stop.
#[derive(Default)]
struct Transfers(Mutex<HashMap<u64, Arc<AtomicBool>>>);

impl Transfers {
    fn begin(&self, id: u64) -> Arc<AtomicBool> {
        let stop = Arc::default();
        self.under_way().insert(id, Arc::clone(&stop));
        stop
    }

    fn cancel(&self, id: u64) {
        if let Some(stop) = self.under_way().get(&id) {
            stop.store(true, Ordering::Relaxed);
        }
    }

    fn end(&self, id: u64) {
        self.under_way().remove(&id);
    }

    fn under_way(&self) -> MutexGuard<'_, HashMap<u64, Arc<AtomicBool>>> {
        self.0.lock().expect("no thread panics holding it")
    }
}

/// What one request is carried out with.
struct Service<'a, Output> {
    app: &'a App<Output>,
    home_trash: &'a Path,
    id: u64,
    /// Whether this request, a transfer, was canceled.
    stop: Arc<AtomicBool>,
    transfers: &'a Transfers,
}

impl<Output: Write> Service<'_, Output> {
    fn carry_out(&self, request: FilesRequest) -> std::result::Result<FilesReply, FilesError> {
        match request {
            FilesRequest::List { folder } => {
                let Listing { items, unnamed } = list(&folder)?;
                Ok(FilesReply::Listing { items, unnamed })
            }
            FilesRequest::Rename { path, name } => Ok(FilesReply::Renamed {
                path: rename(&path, &name)?,
            }),
            FilesRequest::Move { paths, into, clash } => {
                self.transfer(Manner::Move, &paths, &into, &clash)
            }
            FilesRequest::Copy { paths, into, clash } => {
                self.transfer(Manner::Copy, &paths, &into, &clash)
            }
            FilesRequest::Cancel { request } => {
                self.transfers.cancel(request);
                Ok(FilesReply::Canceled)
            }
            FilesRequest::Trash { paths, at } => {
                let trashes = trashes(self.home_trash)?;
                Ok(moved(paths, |path| trashes.put(path, &at)))
            }
            FilesRequest::ListTrash => {
                let InTheTrash {
                    items,
                    unnamed,
                    folders,
                } = trashes(self.home_trash)?.list()?;
                Ok(FilesReply::Trash {
                    items,
                    unnamed,
                    folders,
                })
            }
            FilesRequest::PutBack { paths } => {
                let trashes = trashes(self.home_trash)?;
                Ok(moved(paths, |path| trashes.put_back(path)))
            }
            FilesRequest::Delete { paths } => {
                let trashes = trashes(self.home_trash)?;
                let failed = paths
                    .into_iter()
                    .filter_map(|path| Some(trashes.delete(&path).err()?.about(path)))
                    .collect();
                Ok(FilesReply::Deleted { failed })
            }
        }
    }

    /// Moves or copies `paths`, telling the app how far it is.
    fn transfer(
        &self,
        manner: Manner,
        paths: &[PathBuf],
        into: &Path,
        clash: &Clash,
    ) -> std::result::Result<FilesReply, FilesError> {
        let mut told: Option<Instant> = None;
        let mut going = |done, total| {
            if done == total || told.is_none_or(|at| at.elapsed() >= TOLD_EVERY) {
                told = Some(Instant::now());
                let progress = FilesEvent::Progress {
                    transfer: self.id,
                    done,
                    total,
                };
                self.app
                    .say(&serde_json::to_value(progress).expect("an event is JSON"));
            }
            !self.stop.load(Ordering::Relaxed)
        };
        let trashes = trashes(self.home_trash)?;
        let Transferred {
            moved,
            replaced,
            failed,
        } = transfer(manner, paths, into, clash, &trashes, &mut going);
        Ok(FilesReply::Transferred {
            moved,
            replaced,
            failed,
        })
    }
}

/// This user's trashes, with the drives mounted now.
fn trashes(home: &Path) -> Result<Trashes> {
    Ok(Trashes {
        home: home.to_path_buf(),
        uid: getuid().as_raw(),
        mounts: mounts()?,
        device_of,
    })
}

/// Does `each` to every one of `paths`. One that fails stops no other.
fn moved(
    paths: Vec<PathBuf>,
    each: impl Fn(&Path) -> std::result::Result<PathBuf, FilesError>,
) -> FilesReply {
    let mut moved = Vec::new();
    let mut failed = Vec::new();
    for from in paths {
        match each(&from) {
            Ok(to) => moved.push(Move { from, to }),
            Err(why) => failed.push(why.about(from)),
        }
    }
    FilesReply::Moved { moved, failed }
}

#[cfg(test)]
mod tests {
    use serde_json::json;
    use tempfile::tempdir;

    use super::*;

    /// The replies to `requests`, by id.
    fn replies(requests: &[Value]) -> Vec<Value> {
        replies_with(Path::new("/no/such/trash"), requests)
    }

    fn replies_with(home_trash: &Path, requests: &[Value]) -> Vec<Value> {
        let mut input = Vec::new();
        for request in requests {
            write_message(&mut input, request).expect("a Vec takes any write");
        }
        let mut output = Vec::new();
        serve(home_trash, &mut input.as_slice(), &mut output)
            .expect("the service ends with its input");
        let mut output = output.as_slice();
        let mut replies: Vec<Value> =
            std::iter::from_fn(|| read_message(&mut output).expect("whole messages")).collect();
        replies.sort_by_key(|reply| reply["id"].as_u64());
        replies
    }

    #[test]
    fn each_request_is_answered_under_its_id() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        std::fs::create_dir(at("shelf")).expect("a folder");
        std::fs::write(at("a"), "").expect("a file");

        assert_eq!(
            replies(&[
                json!({"id": 1, "type": "list", "folder": at("shelf")}),
                json!({"id": 2, "type": "rename", "path": at("a"), "name": "b"}),
            ]),
            vec![
                json!({"id": 1, "type": "listing", "items": [], "unnamed": 0}),
                json!({"id": 2, "type": "renamed", "path": at("b")}),
            ]
        );
    }

    #[test]
    fn each_item_is_done_on_its_own_and_one_that_fails_stops_no_other() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        let ask = |request| {
            replies_with(&at("Trash"), &[request])
                .pop()
                .expect("one reply")
        };
        std::fs::write(at("a"), "").expect("a file");
        let missing = json!([{
            "path": at("gone"),
            "trouble": "missing",
            "why": "No such file or directory (os error 2)",
        }]);

        assert_eq!(
            ask(
                json!({"id": 1, "type": "trash", "paths": [at("gone"), at("a")], "at": "2026-12-22T21:30:00"})
            ),
            json!({
                "id": 1,
                "type": "moved",
                "moved": [{"from": at("a"), "to": at("Trash/files/a")}],
                "failed": missing,
            })
        );
        let listed = ask(json!({"id": 2, "type": "list_trash"}));
        assert!(listed["items"]
            .as_array()
            .expect("items")
            .iter()
            .any(
                |item| item["path"] == json!(at("Trash/files/a")) && item["was"] == json!(at("a"))
            ));
        assert_eq!(
            ask(json!({"id": 3, "type": "put_back", "paths": [at("Trash/files/a")]})),
            json!({
                "id": 3,
                "type": "moved",
                "moved": [{"from": at("Trash/files/a"), "to": at("a")}],
                "failed": [],
            })
        );
        assert_eq!(
            ask(json!({"id": 4, "type": "delete", "paths": [at("gone"), at("a")]})),
            json!({"id": 4, "type": "deleted", "failed": missing})
        );
        assert!(!at("a").exists());
    }

    /// The messages the service sends for `requests`, in order.
    fn said(requests: &[Value]) -> Vec<Value> {
        let mut input = Vec::new();
        for request in requests {
            write_message(&mut input, request).expect("a Vec takes any write");
        }
        let mut output = Vec::new();
        serve(
            Path::new("/no/such/trash"),
            &mut input.as_slice(),
            &mut output,
        )
        .expect("the service ends with its input");
        let mut output = output.as_slice();
        std::iter::from_fn(|| read_message(&mut output).expect("whole messages")).collect()
    }

    #[test]
    fn a_copy_tells_how_far_it_is_then_what_it_did() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        std::fs::write(at("a"), "12345").expect("a file");
        std::fs::create_dir(at("b")).expect("a folder");
        assert_eq!(
            said(&[json!({
                "id": 7,
                "type": "copy",
                "paths": [at("a")],
                "into": at("b"),
                "clash": {"type": "refuse"},
            })]),
            vec![
                json!({"type": "progress", "transfer": 7, "done": 0, "total": 5}),
                json!({"type": "progress", "transfer": 7, "done": 5, "total": 5}),
                json!({
                    "id": 7,
                    "type": "transferred",
                    "moved": [{"from": at("a"), "to": at("b/a")}],
                    "replaced": [],
                    "failed": [],
                }),
            ]
        );
    }

    #[test]
    fn a_transfer_that_is_over_cancels_quietly() {
        assert_eq!(
            replies(&[json!({"id": 1, "type": "cancel", "request": 9})]),
            vec![json!({"id": 1, "type": "canceled"})]
        );
    }

    #[test]
    fn a_request_not_carried_out_says_why() {
        let replies = replies(&[
            json!({"id": 1, "type": "list", "folder": "/no/such/folder"}),
            json!({"id": 2, "type": "dance"}),
        ]);
        let troubles: Vec<_> = replies
            .iter()
            .map(|reply| (&reply["type"], &reply["trouble"]))
            .collect();
        assert_eq!(
            troubles,
            vec![
                (&json!("refused"), &json!("missing")),
                (&json!("refused"), &json!("other")),
            ]
        );
    }

    #[test]
    fn an_app_that_is_gone_ends_the_service() {
        struct Gone;
        impl Write for Gone {
            fn write(&mut self, _: &[u8]) -> Result<usize> {
                Err(std::io::ErrorKind::BrokenPipe.into())
            }
            fn flush(&mut self) -> Result<()> {
                Ok(())
            }
        }
        let mut input = Vec::new();
        write_message(&mut input, &json!({"id": 1, "type": "dance"})).expect("a Vec");
        let why =
            serve(Path::new("/"), &mut input.as_slice(), &mut Gone).expect_err("no one to answer");
        assert_eq!(why.kind(), std::io::ErrorKind::BrokenPipe);
    }
}
