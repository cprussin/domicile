//! What the app and the service say. Each request is a [`FilesRequest`]
//! beside an `id`, which its [`FilesReply`] carries. `wire/files.schema.json`
//! is their schema.

use std::path::PathBuf;

use domicile_control::wire_schema::both_ways;
use schemars::{JsonSchema, Schema};
use serde::{Deserialize, Serialize};

/// A request from the app. Each is answered when it is done, so a slow one
/// holds up no other. Paths are absolute.
#[derive(Clone, Debug, Deserialize, JsonSchema, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum FilesRequest {
    /// What `folder` holds, one level deep.
    List { folder: PathBuf },
    /// Gives the item at `path` a new name in the same folder. Refused as
    /// [`Trouble::Taken`] when another item has it.
    Rename { path: PathBuf, name: String },
    /// Puts each item in the trash of the drive it is on. `at` is the local
    /// time, as `2026-12-22T21:30:00`.
    Trash { paths: Vec<PathBuf>, at: String },
    /// What the trash holds, on every drive.
    ListTrash,
    /// Moves each trashed item, by its [`TrashedItem::path`], back to where
    /// it was.
    PutBack { paths: Vec<PathBuf> },
    /// Deletes each item forever, in the trash or not. Refuses a folder that
    /// holds a mounted drive or the trash itself.
    Delete { paths: Vec<PathBuf> },
}

/// The reply to one request.
#[derive(Clone, Debug, JsonSchema, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum FilesReply {
    Listing {
        /// In no order.
        items: Vec<Item>,
        /// How many more items have names that are not UTF-8, which no
        /// message can carry.
        unnamed: u32,
    },
    /// The item has its new name, and is here.
    Renamed { path: PathBuf },
    Trash {
        /// In no order.
        items: Vec<TrashedItem>,
        /// How many more items have names that are not UTF-8.
        unnamed: u32,
        /// The folders the items are in, to watch.
        folders: Vec<PathBuf>,
    },
    /// Each item was moved to `moved`'s `to`, or is in `failed`.
    Moved {
        moved: Vec<Move>,
        failed: Vec<Failure>,
    },
    /// Each item is gone, but those in `failed`.
    Deleted { failed: Vec<Failure> },
    /// Not done. `why` is for the logs; `trouble` is for the user.
    Refused { trouble: Trouble, why: String },
}

/// One thing in a folder.
#[derive(Clone, Debug, JsonSchema, PartialEq, Serialize)]
pub struct Item {
    pub name: String,
    /// What it is, or for a link what it leads to.
    pub kind: ItemKind,
    pub link: bool,
    /// In bytes. 0 for anything but a file.
    pub size: u64,
    /// When its contents last changed, in milliseconds since 1970, if the
    /// drive says.
    pub modified_ms: Option<i64>,
}

/// One thing in the trash.
#[derive(Clone, Debug, JsonSchema, PartialEq, Serialize)]
pub struct TrashedItem {
    /// Where it is in the trash.
    pub path: PathBuf,
    /// Where it was, if the trash says.
    pub was: Option<PathBuf>,
    /// The local time it was trashed, as `2026-12-22T21:30:00`, if the trash
    /// says.
    pub deleted: Option<String>,
    /// Its name here is the trash's, which can differ from the one in `was`.
    pub item: Item,
}

/// Where an item was and where it is.
#[derive(Clone, Debug, JsonSchema, PartialEq, Serialize)]
pub struct Move {
    pub from: PathBuf,
    pub to: PathBuf,
}

/// An item something was not done to. `why` is for the logs; `trouble` is for
/// the user.
#[derive(Clone, Debug, JsonSchema, PartialEq, Serialize)]
pub struct Failure {
    pub path: PathBuf,
    pub trouble: Trouble,
    pub why: String,
}

#[derive(Clone, Copy, Debug, JsonSchema, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ItemKind {
    File,
    Folder,
    /// A link that leads nowhere.
    BrokenLink,
    /// A device, pipe or socket.
    Special,
}

/// Why something was not done, as the app words it.
#[derive(Clone, Copy, Debug, JsonSchema, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Trouble {
    /// Another item has the name.
    Taken,
    /// The drive takes no such name.
    BadName,
    /// The item is gone.
    Missing,
    /// The drive has no trash this user can use.
    NoTrash,
    /// It holds a mounted drive, or the trash.
    InUse,
    /// This user may not, or the drive is read-only.
    NotAllowed,
    /// Anything else.
    Other,
}

/// The JSON Schema of the protocol, for `wire/files.schema.json`.
pub fn schema() -> Schema {
    both_ways(
        "FilesMessage",
        "A message between the Files app and `domicile-files`: a request, or the service's reply to it.",
        |writing| vec![writing.subschema_for::<FilesReply>()],
        |reading| vec![reading.subschema_for::<FilesRequest>()],
    )
}
