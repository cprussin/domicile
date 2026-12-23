//! Answers the app, each request on its own thread.

use std::io::{Read, Result, Write};
use std::sync::Mutex;
use std::thread::scope;

use domicile_control::framed_json::{read_message, write_message};
use serde_json::Value;

use crate::listing::{list, Listing};
use crate::rename::rename;
use crate::trouble::FilesError;
use crate::wire::{FilesReply, FilesRequest};

/// Answers every request `input` holds, then waits for those under way.
pub fn serve(input: &mut impl Read, output: &mut (impl Write + Send)) -> Result<()> {
    let output = Mutex::new(output);
    let said = Mutex::new(Ok(()));
    scope(|requests| -> Result<()> {
        while let Some(message) = read_message(input)? {
            requests.spawn(|| {
                let reply = answer(message);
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
fn answer(message: Value) -> Value {
    let id = message["id"].clone();
    let reply = serde_json::from_value(message)
        .map_err(|why| FilesError::Unread(why.to_string()))
        .and_then(carry_out)
        .unwrap_or_else(|why| FilesReply::Refused {
            trouble: why.trouble(),
            why: why.to_string(),
        });
    let mut reply = serde_json::to_value(reply).expect("a reply is JSON");
    reply["id"] = id;
    reply
}

fn carry_out(request: FilesRequest) -> std::result::Result<FilesReply, FilesError> {
    match request {
        FilesRequest::List { folder } => {
            let Listing { items, unnamed } = list(&folder)?;
            Ok(FilesReply::Listing { items, unnamed })
        }
        FilesRequest::Rename { path, name } => Ok(FilesReply::Renamed {
            path: rename(&path, &name)?,
        }),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;
    use tempfile::tempdir;

    use super::*;

    /// The replies to `requests`, by id.
    fn replies(requests: &[Value]) -> Vec<Value> {
        let mut input = Vec::new();
        for request in requests {
            write_message(&mut input, request).expect("a Vec takes any write");
        }
        let mut output = Vec::new();
        serve(&mut input.as_slice(), &mut output).expect("the service ends with its input");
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
        let why = serve(&mut input.as_slice(), &mut Gone).expect_err("no one to answer");
        assert_eq!(why.kind(), std::io::ErrorKind::BrokenPipe);
    }
}
