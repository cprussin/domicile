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
