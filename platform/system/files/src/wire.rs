//! What the app and the service say. Each request is a [`FilesRequest`]
//! beside an `id`, which its [`FilesReply`] carries; a [`FilesEvent`] comes
//! unasked, with none. `wire/files.schema.json`
//! is their schema.

use std::path::{Path, PathBuf};

use domicile_control::wire_schema::both_ways;
use schemars::{JsonSchema, Schema};
use serde::{Deserialize, Serialize, Serializer};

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
    /// Moves each item into the folder `into`, telling a
    /// [`FilesEvent::Progress`] as it copies to another drive.
    Move {
        paths: Vec<PathBuf>,
        into: PathBuf,
        clash: Clash,
    },
    /// Copies each item into the folder `into`, as [`FilesRequest::Move`]
    /// does. A copy beside its original always gets a new name.
    Copy {
        paths: Vec<PathBuf>,
        into: PathBuf,
        clash: Clash,
    },
    /// Makes a zip called `name` of the items, beside the first, telling a
    /// [`FilesEvent::Progress`]. It gets a new name when another item has it.
    Compress { paths: Vec<PathBuf>, name: String },
    /// Unpacks the zip at `path` beside it, telling a
    /// [`FilesEvent::Progress`]: one item as it is, more in a folder with the
    /// zip's name.
    Extract { path: PathBuf },
    /// Makes a file called `name` in the folder `into` of `contents`, in
    /// base64. It gets a new name when another item has it. When there is
    /// `more`, it is hidden until a [`FilesRequest::Keep`] of the path told.
    Save {
        into: PathBuf,
        name: String,
        contents: String,
        more: bool,
    },
    /// Adds `contents`, in base64, to the end of the file at `path`: the rest
    /// of one too large for a message.
    Append { path: PathBuf, contents: String },
    /// Gives the file at `path`, now whole, its name, as a
    /// [`FilesRequest::Save`] with no more does.
    Keep { path: PathBuf, name: String },
    /// Finds what matches `query` in `folder` and every folder in it. Each
    /// [`FilesEvent::Found`] holds some, names before contents.
    Search { folder: PathBuf, query: Query },
    /// Stops the move, copy, zip or search the request with the id `request` asked
    /// for. Its reply says what was done by then.
    Cancel { request: u64 },
    /// Puts each item in the trash of the drive it is on. `at` is the local
    /// time, as `2026-12-22T21:30:00`.
    Trash { paths: Vec<PathBuf>, at: String },
    /// What the trash holds, on every drive.
    ListTrash,
    /// The apps that open the item at `path`.
    Openers { path: PathBuf },
    /// How much room the drive that `path` is on has.
    Space { path: PathBuf },
    /// The kept thumbnail of the file at `path`.
    Thumbnail { path: PathBuf },
    /// Keeps `picture`, a PNG of at most 256 pixels a side in base64, as the
    /// thumbnail of the file at `path`, for every app of the desk. `changed` is
    /// what [`FilesReply::Thumbnail`] said before the picture was drawn.
    KeepThumbnail {
        path: PathBuf,
        picture: String,
        changed: i64,
    },
    /// Moves each trashed item, by its [`TrashedItem::path`], back to where
    /// it was.
    PutBack { paths: Vec<PathBuf> },
    /// Deletes each item forever, in the trash or not. Refuses a folder that
    /// holds a mounted drive or the trash itself.
    Delete { paths: Vec<PathBuf> },
}

/// What a search looks for. Hidden items and what links lead to are left out.
#[derive(Clone, Debug, Deserialize, JsonSchema, PartialEq)]
pub struct Query {
    /// Words that must each be in the name, or in the words of a text file,
    /// Office document or PDF.
    pub text: String,
    /// Only files with one of these endings, such as `jpg`, unless empty.
    pub endings: Vec<String>,
    /// Only what changed since, in milliseconds since 1970.
    pub changed_since_ms: Option<i64>,
    /// Only files of more bytes.
    pub larger_than: Option<u64>,
}

/// What to do with an item whose name is taken where it goes.
#[derive(Clone, Debug, Deserialize, JsonSchema, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Clash {
    /// Leave it where it is, as [`Trouble::Taken`].
    Refuse,
    /// Give it a new name, such as `photo (2).jpg`.
    KeepBoth,
    /// Put what has the name in the trash. `at` is the local time, as
    /// `2026-12-22T21:30:00`.
    Replace { at: String },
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
    Renamed {
        path: PathBuf,
    },
    /// The file was made, and is here.
    Saved {
        path: PathBuf,
    },
    Appended,
    Trash {
        /// In no order.
        items: Vec<TrashedItem>,
        /// How many more items have names that are not UTF-8.
        unnamed: u32,
        /// The folders the items are in, to watch.
        folders: Vec<PathBuf>,
    },
    Openers {
        /// The one to open it with first, or every app that opens files when
        /// none is for its type.
        apps: Vec<Opener>,
        /// Whether any is for its type.
        known: bool,
    },
    /// In bytes.
    Space {
        /// What this user can still fill.
        free: u64,
        total: u64,
    },
    Thumbnail {
        /// When the file changed, in seconds since 1970.
        changed: i64,
        /// A PNG in base64, if one is kept that is newer than the file.
        picture: Option<String>,
    },
    ThumbnailKept,
    /// Each item was moved to `moved`'s `to`, or is in `failed`.
    Moved {
        moved: Vec<Move>,
        failed: Vec<Failure>,
    },
    /// Each item was moved or copied to `moved`'s `to`, or is in `failed`, or in
    /// both when a move could not delete the original. A
    /// copied folder's `failed` can name items in it, left out of the copy.
    /// A zip was made or unpacked at the one `to`.
    Transferred {
        moved: Vec<Move>,
        /// What was in the way, now in the trash.
        replaced: Vec<Move>,
        failed: Vec<Failure>,
    },
    /// The search is over. `all` is false when it stopped at the most a
    /// search finds, or was canceled.
    Searched {
        all: bool,
    },
    /// The request was told to stop, if it was still going.
    Canceled,
    /// Each item is gone, but those in `failed`.
    Deleted {
        failed: Vec<Failure>,
    },
    /// Not done. `why` is for the logs; `trouble` is for the user.
    Refused {
        trouble: Trouble,
        why: String,
    },
}

/// A message the service sends unasked.
#[derive(Clone, Debug, JsonSchema, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum FilesEvent {
    /// How many bytes of the `total` the request with the id `transfer` has
    /// copied, zipped or unpacked.
    Progress {
        transfer: u64,
        done: u64,
        total: u64,
    },
    /// More of what the request with the id `search` looks for.
    Found { search: u64, hits: Vec<Hit> },
}

/// One thing a search found.
#[derive(Clone, Debug, JsonSchema, PartialEq, Serialize)]
pub struct Hit {
    pub path: PathBuf,
    pub item: Item,
    /// The line of its text a word is in, when the name alone does not match.
    pub line: Option<String>,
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

/// An app that opens a file.
#[derive(Clone, Debug, JsonSchema, PartialEq, Serialize)]
pub struct Opener {
    /// Its desktop file id, which `domicile open --with` takes.
    pub id: String,
    pub name: String,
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
    // Told as well as text can: what is in a folder can have any name.
    #[serde(serialize_with = "as_text")]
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
    /// The drive is full.
    NoRoom,
    /// The drive takes no file this large.
    TooBig,
    /// A folder cannot go into itself, or an item replace the folder it is in.
    IntoItself,
    /// The zip is damaged, or packed in a way this service can't read.
    Damaged,
    /// The zip has a password.
    Locked,
    /// The app canceled it.
    Canceled,
    /// The drive failed, or is no longer connected.
    NoAnswer,
    /// It holds a mounted drive, or the trash.
    InUse,
    /// This user may not, or the drive is read-only.
    NotAllowed,
    /// Anything else.
    Other,
}

fn as_text<To: Serializer>(path: &Path, to: To) -> Result<To::Ok, To::Error> {
    to.collect_str(&path.display())
}

/// The JSON Schema of the protocol, for `wire/files.schema.json`.
pub fn schema() -> Schema {
    both_ways(
        "FilesMessage",
        "A message between the Files app and `domicile-files`: a request, the service's reply to it, or an event.",
        |writing| vec![writing.subschema_for::<FilesReply>(), writing.subschema_for::<FilesEvent>()],
        |reading| vec![reading.subschema_for::<FilesRequest>()],
    )
}
