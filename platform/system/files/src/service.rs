//! Answers the app, each request on its own thread.

use std::io::{Read, Result, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::thread::scope;

use domicile_control::framed_json::{read_message, write_message};
use rustix::process::getuid;
use serde_json::Value;

use crate::listing::{list, Listing};
use crate::mounts::mounts;
use crate::rename::rename;
use crate::trash::{device_of, InTheTrash, Trashes};
use crate::trouble::FilesError;
use crate::wire::{Failure, FilesReply, FilesRequest, Move};

/// Answers every request `input` holds, then waits for those under way.
///
/// `home_trash` is `$XDG_DATA_HOME/Trash`.
pub fn serve(
    home_trash: &Path,
    input: &mut impl Read,
    output: &mut (impl Write + Send),
) -> Result<()> {
    let output = Mutex::new(output);
    let said = Mutex::new(Ok(()));
    scope(|requests| -> Result<()> {
        while let Some(message) = read_message(input)? {
            requests.spawn(|| {
                let reply = answer(home_trash, message);
                let sent = write_message(*output.lock().expect("no writer panics"), &reply);
                if sent.is_err() {
                    *said.lock().expect("no thread panics holding it") = sent;
                }
            });
        }
        Ok(())
    })?;
    said.into_inner().expect("no thread panics holding it")
}

/// The reply to `message`, under its id.
fn answer(home_trash: &Path, message: Value) -> Value {
    let id = message["id"].clone();
    let reply = serde_json::from_value(message)
        .map_err(|why| FilesError::Unread(why.to_string()))
        .and_then(|request| carry_out(home_trash, request))
        .unwrap_or_else(|why| FilesReply::Refused {
            trouble: why.trouble(),
            why: why.to_string(),
        });
    let mut reply = serde_json::to_value(reply).expect("a reply is JSON");
    reply["id"] = id;
    reply
}

fn carry_out(
    home_trash: &Path,
    request: FilesRequest,
) -> std::result::Result<FilesReply, FilesError> {
    match request {
        FilesRequest::List { folder } => {
            let Listing { items, unnamed } = list(&folder)?;
            Ok(FilesReply::Listing { items, unnamed })
        }
        FilesRequest::Rename { path, name } => Ok(FilesReply::Renamed {
            path: rename(&path, &name)?,
        }),
        FilesRequest::Trash { paths, at } => {
            let trashes = trashes(home_trash)?;
            Ok(moved(paths, |path| trashes.put(path, &at)))
        }
        FilesRequest::ListTrash => {
            let InTheTrash {
                items,
                unnamed,
                folders,
            } = trashes(home_trash)?.list()?;
            Ok(FilesReply::Trash {
                items,
                unnamed,
                folders,
            })
        }
        FilesRequest::PutBack { paths } => {
            let trashes = trashes(home_trash)?;
            Ok(moved(paths, |path| trashes.put_back(path)))
        }
        FilesRequest::Delete { paths } => {
            let trashes = trashes(home_trash)?;
            let failed = paths
                .into_iter()
                .filter_map(|path| Some(failure(trashes.delete(&path).err()?, path)))
                .collect();
            Ok(FilesReply::Deleted { failed })
        }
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
            Err(why) => failed.push(failure(why, from)),
        }
    }
    FilesReply::Moved { moved, failed }
}

fn failure(why: FilesError, path: PathBuf) -> Failure {
    Failure {
        path,
        trouble: why.trouble(),
        why: why.to_string(),
    }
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
