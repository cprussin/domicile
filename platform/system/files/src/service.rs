//! Answers the app, each request on its own thread.

use std::collections::HashMap;
use std::fs::File;
use std::io::{Error, ErrorKind, Read, Result, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread::scope;
use std::time::{Duration, Instant};

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use domicile_control::framed_json::{read_body, write_message};
use domicile_xdg::opening::{openers, Places};
use rustix::fs::statvfs;
use rustix::process::getuid;
use serde::Deserialize;
use serde_json::Value;

use crate::archive::{compress, extract};
use crate::listing::{list, Listing};
use crate::mounts::mounts;
use crate::rename::rename;
use crate::saving::{append, save, Saving};
use crate::search::search;
use crate::thumbnails::Thumbnails;
use crate::transfer::{transfer, Manner, Transferred};
use crate::trash::{device_of, InTheTrash, Trashes};
use crate::trouble::FilesError;
use crate::wire::{Clash, FilesEvent, FilesReply, FilesRequest, Hit, Move, Opener, Query, Trouble};

/// The most a search finds.
const MOST_FOUND: usize = 2000;

/// How often the app hears how far a copy is, or what a search found.
const TOLD_EVERY: Duration = Duration::from_millis(100);

/// Where the desk keeps what the service reads besides the user's folders.
pub struct Desk {
    /// `$XDG_DATA_HOME/Trash`.
    pub home_trash: PathBuf,
    /// The words in the PDF a file holds, if it can be read.
    pub pdf_words: fn(File) -> Option<String>,
    /// Its applications.
    pub places: Places,
    /// `$XDG_CACHE_HOME/thumbnails`.
    pub thumbnails: PathBuf,
}

/// Answers every request `input` holds, then waits for those under way.
pub fn serve(desk: &Desk, input: &mut impl Read, output: &mut (impl Write + Send)) -> Result<()> {
    let app = App {
        output: Mutex::new(output),
        lost: Mutex::new(Ok(())),
    };
    let under_way = UnderWay::default();
    let saving = Saving::default();
    scope(|requests| -> Result<()> {
        while let Some(message) = read_body(input)? {
            let Asked { id } = serde_json::from_slice(&message).unwrap_or_default();
            let request = serde_json::from_slice(&message);
            // Known before the next request is read, which can cancel it.
            let stop = matches!(
                request,
                Ok(FilesRequest::Move { .. }
                    | FilesRequest::Copy { .. }
                    | FilesRequest::Compress { .. }
                    | FilesRequest::Extract { .. }
                    | FilesRequest::Search { .. })
            )
            .then(|| under_way.begin(id));
            let service = Service {
                app: &app,
                desk,
                id,
                stop: stop.unwrap_or_default(),
                under_way: &under_way,
                saving: &saving,
            };
            requests.spawn(move || {
                let reply = request
                    .map_err(|why| FilesError::Unread(why.to_string()))
                    .and_then(|request| service.carry_out(request))
                    .unwrap_or_else(|why| FilesReply::Refused {
                        trouble: why.trouble(),
                        why: why.to_string(),
                    });
                service.under_way.end(id);
                service.app.answer(id, &reply);
            });
        }
        Ok(())
    })?;
    app.lost.into_inner().expect("no thread panics holding it")
}

/// What a request is answered under, read apart from the rest: what is wrong
/// with that, such as text that holds half an emoji, is told under it.
#[derive(Default, Deserialize)]
struct Asked {
    #[serde(default)]
    id: u64,
}

/// The app, as every request's thread speaks to it.
struct App<Output> {
    output: Mutex<Output>,
    /// Why it could not be spoken to, if it could not.
    lost: Mutex<Result<()>>,
}

impl<Output: Write> App<Output> {
    /// Answers the request `id`: a reply no message can hold is refused, as the
    /// app waits for one.
    fn answer(&self, id: u64, reply: &FilesReply) {
        let send = |reply| {
            let mut reply = serde_json::to_value(reply)
                .map_err(|why| Error::new(ErrorKind::InvalidData, why))?;
            reply["id"] = id.into();
            self.send(&reply)
        };
        self.keep(match send(reply) {
            Err(why) if why.kind() == ErrorKind::InvalidData => send(&FilesReply::Refused {
                trouble: Trouble::Other,
                why: why.to_string(),
            }),
            sent => sent,
        });
    }

    fn say(&self, message: &Value) {
        self.keep(self.send(message));
    }

    fn send(&self, message: &Value) -> Result<()> {
        write_message(&mut *self.output.lock().expect("no writer panics"), message)
    }

    fn keep(&self, sent: Result<()>) {
        if sent.is_err() {
            *self.lost.lock().expect("no thread panics holding it") = sent;
        }
    }
}

/// The moves, copies, zips and searches under way, and whether each should stop.
#[derive(Default)]
struct UnderWay(Mutex<HashMap<u64, Arc<AtomicBool>>>);

impl UnderWay {
    fn begin(&self, id: u64) -> Arc<AtomicBool> {
        let stop = Arc::default();
        self.stops().insert(id, Arc::clone(&stop));
        stop
    }

    fn cancel(&self, id: u64) {
        if let Some(stop) = self.stops().get(&id) {
            stop.store(true, Ordering::Relaxed);
        }
    }

    fn end(&self, id: u64) {
        self.stops().remove(&id);
    }

    fn stops(&self) -> MutexGuard<'_, HashMap<u64, Arc<AtomicBool>>> {
        self.0.lock().expect("no thread panics holding it")
    }
}

/// What one request is carried out with.
struct Service<'a, Output> {
    app: &'a App<Output>,
    desk: &'a Desk,
    id: u64,
    /// Whether this request was canceled.
    stop: Arc<AtomicBool>,
    under_way: &'a UnderWay,
    saving: &'a Saving,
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
            FilesRequest::Compress { paths, name } => {
                self.telling(|going| compress(&paths, &name, going))
            }
            FilesRequest::Extract { path } => self.telling(|going| extract(&path, going)),
            FilesRequest::Save {
                into,
                name,
                contents,
                more,
            } => {
                let contents = decoded(&contents)?;
                Ok(FilesReply::Saved {
                    path: if more {
                        self.saving.start(&into, &name, &contents)?
                    } else {
                        save(&into, &name, &contents)?
                    },
                })
            }
            FilesRequest::Keep { path, name } => Ok(FilesReply::Saved {
                path: self.saving.keep(&path, &name)?,
            }),
            FilesRequest::Append { path, contents } => {
                append(&path, &decoded(&contents)?)?;
                Ok(FilesReply::Appended)
            }
            FilesRequest::Search { folder, query } => self.search(&folder, &query),
            FilesRequest::Cancel { request } => {
                self.under_way.cancel(request);
                Ok(FilesReply::Canceled)
            }
            FilesRequest::Trash { paths, at } => {
                let trashes = trashes(&self.desk.home_trash)?;
                Ok(moved(paths, |path| trashes.put(path, &at)))
            }
            FilesRequest::ListTrash => {
                let InTheTrash {
                    items,
                    unnamed,
                    folders,
                } = trashes(&self.desk.home_trash)?.list()?;
                Ok(FilesReply::Trash {
                    items,
                    unnamed,
                    folders,
                })
            }
            FilesRequest::Openers { path } => {
                let found = openers(&path, &self.desk.places)?;
                Ok(FilesReply::Openers {
                    known: found.known,
                    apps: found
                        .apps
                        .into_iter()
                        .map(|opener| Opener {
                            id: opener.entry.id,
                            name: opener.entry.name,
                        })
                        .collect(),
                })
            }
            FilesRequest::Space { path } => {
                let drive = statvfs(&path).map_err(std::io::Error::from)?;
                Ok(FilesReply::Space {
                    free: drive.f_bavail * drive.f_frsize,
                    total: drive.f_blocks * drive.f_frsize,
                })
            }
            FilesRequest::Thumbnail { path } => {
                let found = self.thumbnails().of(&path)?;
                Ok(FilesReply::Thumbnail {
                    changed: found.changed,
                    picture: found.picture.map(|picture| STANDARD.encode(picture)),
                })
            }
            FilesRequest::KeepThumbnail {
                path,
                picture,
                changed,
            } => {
                let picture = STANDARD
                    .decode(picture)
                    .map_err(|why| FilesError::BadPicture(why.to_string()))?;
                self.thumbnails().keep(&path, &picture, changed)?;
                Ok(FilesReply::ThumbnailKept)
            }
            FilesRequest::PutBack { paths } => {
                let trashes = trashes(&self.desk.home_trash)?;
                Ok(moved(paths, |path| trashes.put_back(path)))
            }
            FilesRequest::Delete { paths } => {
                let trashes = trashes(&self.desk.home_trash)?;
                let failed = paths
                    .into_iter()
                    .filter(|path| !self.saving.give_up(path))
                    .filter_map(|path| Some(trashes.delete(&path).err()?.about(path)))
                    .collect();
                Ok(FilesReply::Deleted { failed })
            }
        }
    }

    fn thumbnails(&self) -> Thumbnails<'_> {
        Thumbnails::kept_in(&self.desk.thumbnails)
    }

    /// Searches `folder`, telling the app what it finds as it does.
    fn search(&self, folder: &Path, query: &Query) -> std::result::Result<FilesReply, FilesError> {
        let mut hits = Vec::new();
        let mut found = 0;
        let mut told = Instant::now();
        let mut all = true;
        search(folder, query, self.desk.pdf_words, &mut |hit| {
            found += usize::from(hit.is_some());
            hits.extend(hit);
            if !hits.is_empty() && told.elapsed() >= TOLD_EVERY {
                self.found(&mut hits);
                told = Instant::now();
            }
            all = found < MOST_FOUND && !self.stop.load(Ordering::Relaxed);
            all
        })?;
        if !hits.is_empty() {
            self.found(&mut hits);
        }
        Ok(FilesReply::Searched { all })
    }

    fn found(&self, hits: &mut Vec<Hit>) {
        self.tell(&FilesEvent::Found {
            search: self.id,
            hits: std::mem::take(hits),
        });
    }

    fn tell(&self, event: &FilesEvent) {
        self.app
            .say(&serde_json::to_value(event).expect("an event is JSON"));
    }

    /// Moves or copies `paths`, telling the app how far it is.
    fn transfer(
        &self,
        manner: Manner,
        paths: &[PathBuf],
        into: &Path,
        clash: &Clash,
    ) -> std::result::Result<FilesReply, FilesError> {
        let trashes = trashes(&self.desk.home_trash)?;
        self.telling(|going| Ok(transfer(manner, paths, into, clash, &trashes, going)))
    }

    /// Carries out `transfer`, telling the app how far it is.
    fn telling(
        &self,
        transfer: impl FnOnce(
            &mut dyn FnMut(u64, u64) -> bool,
        ) -> std::result::Result<Transferred, FilesError>,
    ) -> std::result::Result<FilesReply, FilesError> {
        let mut told: Option<(Instant, u64)> = None;
        let Transferred {
            moved,
            replaced,
            failed,
        } = transfer(&mut |done, total| {
            let tells = told.is_none_or(|(at, before)| {
                at.elapsed() >= TOLD_EVERY || (done == total && before != done)
            });
            if tells {
                told = Some((Instant::now(), done));
                self.tell(&FilesEvent::Progress {
                    transfer: self.id,
                    done,
                    total,
                });
            }
            !self.stop.load(Ordering::Relaxed)
        })?;
        Ok(FilesReply::Transferred {
            moved,
            replaced,
            failed,
        })
    }
}

/// What `contents` is base64 of.
fn decoded(contents: &str) -> std::result::Result<Vec<u8>, FilesError> {
    STANDARD
        .decode(contents)
        .map_err(|why| FilesError::Unread(why.to_string()))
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
    use std::ffi::OsStr;
    use std::os::unix::ffi::OsStrExt as _;
    use std::os::unix::net::UnixListener;

    use domicile_control::framed_json::read_message;
    use serde_json::json;
    use tempfile::tempdir;

    use super::*;

    #[test]
    fn a_file_is_told_with_the_apps_that_open_it() {
        let data = tempdir().expect("a folder");
        let write = |path: &str, text: &str| {
            let path = data.path().join(path);
            std::fs::create_dir_all(path.parent().expect("a parent")).expect("a folder");
            std::fs::write(path, text).expect("a file");
        };
        write("mime/globs2", "50:image/png:*.png\n");
        write(
            "applications/viewer.desktop",
            "[Desktop Entry]\nType=Application\nName=Viewer\nExec=viewer %f\nMimeType=image/png;\n",
        );
        write("a.png", "");
        let mut desk = bare_desk(&data.path().join("Trash"));
        desk.places.data_dirs = vec![data.path().to_path_buf()];

        let path = data.path().join("a.png");
        assert_eq!(
            replies_on(&desk, &[json!({"id": 1, "type": "openers", "path": path})]),
            vec![json!({
                "id": 1,
                "type": "openers",
                "apps": [{"id": "viewer.desktop", "name": "Viewer"}],
                "known": true,
            })]
        );
    }

    #[test]
    fn a_drives_room_is_told_for_any_path_on_it() {
        let folder = tempdir().expect("a folder");
        let replies = replies(&[json!({"id": 1, "type": "space", "path": folder.path()})]);
        let bytes = |field: &str| replies[0][field].as_u64().expect("a size");
        assert!(bytes("total") > 0);
        assert!(bytes("free") <= bytes("total"));
    }

    #[test]
    fn a_file_saved_in_parts_has_its_name_once_it_is_whole() {
        let folder = tempdir().expect("a folder");
        let names = || {
            let entries = std::fs::read_dir(folder.path()).expect("a folder");
            let mut names: Vec<_> = entries
                .map(|entry| entry.expect("an item").file_name().into_string())
                .map(|name| name.expect("a UTF-8 name"))
                .filter(|name| !name.starts_with('.'))
                .collect();
            names.sort();
            names
        };
        std::fs::write(folder.path().join("a.txt"), "").expect("a file");
        let desk = bare_desk(Path::new("/no/such/trash"));
        talking_to(&desk, |ask| {
            let mut started = || {
                let save = json!({
                    "id": 1, "type": "save", "into": folder.path(), "name": "a.txt",
                    "contents": "b25l", "more": true,
                });
                ask(save)["path"].clone()
            };
            let (path, given_up) = (started(), started());
            assert_eq!(
                ask(json!({"id": 2, "type": "append", "path": path, "contents": "dHdv"})),
                json!({"id": 2, "type": "appended"})
            );
            assert_eq!(names(), ["a.txt"]);
            let kept = folder.path().join("a (2).txt");
            assert_eq!(
                ask(json!({"id": 3, "type": "keep", "path": path, "name": "a.txt"})),
                json!({"id": 3, "type": "saved", "path": kept})
            );
            assert_eq!(std::fs::read(&kept).expect("the file"), b"onetwo");
            assert_eq!(
                ask(json!({"id": 4, "type": "delete", "paths": [given_up]})),
                json!({"id": 4, "type": "deleted", "failed": []})
            );
            assert_eq!(
                std::fs::read_dir(folder.path()).expect("a folder").count(),
                2
            );
            // One the app never ends, as its window closes.
            ask(json!({
                "id": 5, "type": "save", "into": folder.path(), "name": "b.txt",
                "contents": "b25l", "more": true,
            }));
        });
        assert_eq!(
            std::fs::read_dir(folder.path()).expect("a folder").count(),
            2
        );
    }

    #[test]
    fn a_picture_the_app_makes_is_the_files_thumbnail() {
        let folder = tempdir().expect("a folder");
        let path = folder.path().join("a.png");
        std::fs::write(&path, "").expect("a file");
        let mut desk = bare_desk(Path::new("/no/such/trash"));
        desk.thumbnails = folder.path().join("thumbnails");
        let ask = |request| replies_on(&desk, &[request]).pop().expect("one reply");
        let find = || ask(json!({"id": 1, "type": "thumbnail", "path": path}));

        let found = find();
        let changed = &found["changed"];
        assert_eq!(
            found,
            json!({"id": 1, "type": "thumbnail", "changed": changed, "picture": null})
        );
        // One gray pixel.
        let picture = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==";
        assert_eq!(
            ask(json!({
                "id": 2, "type": "keep_thumbnail", "path": path, "picture": picture,
                "changed": changed,
            })),
            json!({"id": 2, "type": "thumbnail_kept"})
        );
        assert!(find()["picture"]
            .as_str()
            .is_some_and(|kept| kept.starts_with("iVBORw0KGgo")));
    }

    /// Runs `talk` with what asks the service on `desk` one thing at a time.
    fn talking_to(desk: &Desk, talk: impl FnOnce(&mut dyn FnMut(Value) -> Value)) {
        let (mut input, mut asks) = std::io::pipe().expect("a pipe");
        let (mut answers, mut output) = std::io::pipe().expect("a pipe");
        scope(|threads| {
            threads.spawn(move || serve(desk, &mut input, &mut output).expect("it ends"));
            talk(&mut |request| {
                write_message(&mut asks, &request).expect("the service listens");
                read_message(&mut answers)
                    .expect("a whole message")
                    .expect("a reply")
            });
            drop(asks);
        });
    }

    /// The replies to `requests`, by id.
    fn replies(requests: &[Value]) -> Vec<Value> {
        replies_with(Path::new("/no/such/trash"), requests)
    }

    fn replies_with(home_trash: &Path, requests: &[Value]) -> Vec<Value> {
        replies_on(&bare_desk(home_trash), requests)
    }

    /// A desk with no applications.
    fn bare_desk(home_trash: &Path) -> Desk {
        Desk {
            home_trash: home_trash.to_path_buf(),
            pdf_words: |_| None,
            places: Places {
                data_dirs: Vec::new(),
                lists: Vec::new(),
                terminal: None,
            },
            thumbnails: PathBuf::from("/no/such/thumbnails"),
        }
    }

    fn replies_on(desk: &Desk, requests: &[Value]) -> Vec<Value> {
        let mut input = Vec::new();
        for request in requests {
            write_message(&mut input, request).expect("a Vec takes any write");
        }
        replies_to(desk, &input)
    }

    /// The replies to what `input` holds, by id.
    fn replies_to(desk: &Desk, mut input: &[u8]) -> Vec<Value> {
        let mut output = Vec::new();
        serve(desk, &mut input, &mut output).expect("the service ends with its input");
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
            &bare_desk(Path::new("/no/such/trash")),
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
    fn a_copy_of_many_empty_files_tells_no_more_than_the_app_can_show() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        std::fs::create_dir_all(at("a")).expect("a folder");
        std::fs::create_dir_all(at("b")).expect("a folder");
        for index in 0..200 {
            std::fs::write(at("a").join(index.to_string()), "").expect("a file");
        }
        let said = said(&[json!({
            "id": 7,
            "type": "copy",
            "paths": [at("a")],
            "into": at("b"),
            "clash": {"type": "refuse"},
        })]);
        assert!(said.len() < 100, "{}", said.len());
    }

    #[test]
    fn a_zip_is_made_and_unpacked() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        std::fs::write(at("a"), "12345").expect("a file");
        let last = |request| said(&[request]).pop().expect("a reply");
        for (request, from, to) in [
            (
                json!({"id": 7, "type": "compress", "paths": [at("a")], "name": "a.zip"}),
                "a",
                "a.zip",
            ),
            (
                json!({"id": 7, "type": "extract", "path": at("a.zip")}),
                "a.zip",
                "a (2)",
            ),
        ] {
            assert_eq!(
                last(request),
                json!({
                    "id": 7,
                    "type": "transferred",
                    "moved": [{"from": at(from), "to": at(to)}],
                    "replaced": [],
                    "failed": [],
                })
            );
        }
        assert_eq!(
            last(json!({"id": 7, "type": "extract", "path": at("a")}))["trouble"],
            json!("damaged")
        );
    }

    #[test]
    fn a_search_tells_what_it_finds_before_it_is_over() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        std::fs::write(at("a"), "").expect("a file");
        std::fs::write(at("b"), "see a").expect("a file");
        let mut said = said(&[json!({
            "id": 3,
            "type": "search",
            "folder": folder.path(),
            "query": {"text": "a", "endings": [], "changed_since_ms": null, "larger_than": null},
        })]);
        assert_eq!(
            said.pop(),
            Some(json!({"id": 3, "type": "searched", "all": true}))
        );
        let hits: Vec<_> = said
            .iter()
            .flat_map(|event| {
                assert_eq!(
                    (&event["type"], &event["search"]),
                    (&json!("found"), &json!(3))
                );
                event["hits"].as_array().expect("hits")
            })
            .map(|hit| (&hit["path"], &hit["line"]))
            .collect();
        assert_eq!(
            hits,
            vec![
                (&json!(at("a")), &Value::Null),
                (&json!(at("b")), &json!("see a"))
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

    /// Half of an emoji is no text, though an app can write it as JSON.
    #[test]
    fn a_request_that_cannot_be_read_is_refused_and_the_next_answered() {
        let mut input = Vec::new();
        for request in [
            br#"{"id":1,"type":"rename","path":"/a","name":"\ud83d"}"#.as_slice(),
            br#"{"id":2,"type":"cancel","request":9}"#,
        ] {
            let length = u32::try_from(request.len()).expect("a short request");
            input.extend(length.to_ne_bytes());
            input.extend(request);
        }
        let mut replies = replies_to(&bare_desk(Path::new("/no/such/trash")), &input);
        assert_eq!(replies.pop(), Some(json!({"id": 2, "type": "canceled"})));
        let refused = replies.pop().expect("a reply");
        assert_eq!(
            (&refused["id"], &refused["type"]),
            (&json!(1), &json!("refused"))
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
    fn what_failed_is_told_whatever_its_name() {
        let folder = tempdir().expect("a folder");
        let at = |name: &str| folder.path().join(name);
        std::fs::create_dir_all(at("from")).expect("a folder");
        std::fs::create_dir_all(at("to")).expect("a folder");
        let socket = at("from").join(OsStr::from_bytes(b"caf\xe9"));
        let _socket = UnixListener::bind(socket).expect("a socket");
        let copy = json!({
            "id": 1, "type": "copy", "paths": [at("from")], "into": at("to"),
            "clash": {"type": "refuse"},
        });
        let replies = replies_on(&bare_desk(&at("Trash")), &[copy]);
        let told = replies.last().expect("a reply");
        assert_eq!(told["failed"][0]["path"], json!(at("from/caf\u{fffd}")));
    }

    #[test]
    fn a_reply_no_message_can_hold_is_refused() {
        /// Takes nothing as large as a listing.
        #[derive(Default)]
        struct Small(Vec<u8>);
        impl Write for Small {
            fn write(&mut self, more: &[u8]) -> Result<usize> {
                if more.len() > 200 {
                    return Err(ErrorKind::InvalidData.into());
                }
                self.0.write(more)
            }
            fn flush(&mut self) -> Result<()> {
                Ok(())
            }
        }
        let folder = tempdir().expect("a folder");
        for index in 0..10 {
            File::create(folder.path().join(format!("{index}"))).expect("a file");
        }
        let mut input = Vec::new();
        let list = json!({"id": 1, "type": "list", "folder": folder.path()});
        write_message(&mut input, &list).expect("a Vec");
        let mut output = Small::default();
        serve(
            &bare_desk(folder.path()),
            &mut input.as_slice(),
            &mut output,
        )
        .expect("the app was answered");
        let said = String::from_utf8_lossy(&output.0);
        assert!(said.contains("\"type\":\"refused\""), "{said}");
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
        let why = serve(&bare_desk(Path::new("/")), &mut input.as_slice(), &mut Gone)
            .expect_err("no one to answer");
        assert_eq!(why.kind(), std::io::ErrorKind::BrokenPipe);
    }
}
