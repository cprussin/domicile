//! What the app and the service say. Each request is a [`ScannerRequest`] beside an
//! `id`, which its [`ScannerReply`] carries; an [`ScannerEvent`] comes unasked, with none.
//! `wire/scanner.schema.json` is their schema.

use std::path::PathBuf;

use domicile_control::wire_schema::both_ways;
use schemars::{JsonSchema, Schema};
use serde::{Deserialize, Serialize};

/// A request from the app. Requests are answered in order, except
/// [`ScannerRequest::Cancel`], which stops the scan under way.
#[derive(Clone, Debug, Deserialize, JsonSchema, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ScannerRequest {
    /// Looks for scanners. Takes seconds when it searches the network.
    Devices,
    /// Opens the scanner with this [`Device::name`], closing the one open.
    /// A name no search found works too, such as a network scanner's address.
    Open { device: String },
    /// Sets one option. The others can change with it, so the reply holds
    /// them all.
    Set { option: u32, value: Value },
    /// Lets the driver choose an option's value.
    SetAutomatic { option: u32 },
    /// Presses an option of [`Kind::Button`].
    Press { option: u32 },
    /// Scans one page to a new PNG file, kept until it is removed.
    Scan,
    /// Stops the scan the request with the id `scan` asked for.
    Cancel { scan: u64 },
    /// Ends the scan, or the run of scans from a feeder. A feeder gives its
    /// next page to the next [`ScannerRequest::Scan`] until then.
    Finish,
    /// Closes the open scanner, so another program can use it.
    Close,
    /// Deletes the files of pages the app is done with.
    Remove { pages: Vec<PathBuf> },
}

/// The reply to one request.
#[derive(Clone, Debug, JsonSchema, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ScannerReply {
    Devices {
        devices: Vec<Device>,
    },
    /// The open scanner's options, in its driver's order.
    Options {
        options: Vec<ScannerOption>,
    },
    Scanned {
        page: Page,
    },
    /// The feeder has no more pages.
    FeederEmpty,
    /// The app canceled the scan.
    Canceled,
    /// Done, with nothing to say.
    Done,
    /// Not done. `why` is for the logs; `trouble` is for the user.
    Refused {
        trouble: Trouble,
        why: String,
    },
}

/// A message the service sends unasked.
#[derive(Clone, Copy, Debug, JsonSchema, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ScannerEvent {
    /// How much of its page the scan with this request `id` has read. No
    /// `percent` from a scanner that does not know the page's length.
    Progress { scan: u64, percent: Option<u32> },
}

/// A scanner SANE found.
#[derive(Clone, Debug, JsonSchema, PartialEq, Serialize)]
pub struct Device {
    /// SANE's name for it, which opens it.
    pub name: String,
    pub vendor: String,
    pub model: String,
    /// SANE's words for what it is, such as `flatbed scanner`.
    pub kind: String,
}

/// One option of a scanner, as its driver describes it.
#[derive(Clone, Debug, JsonSchema, PartialEq, Serialize)]
pub struct ScannerOption {
    /// Its number, which [`ScannerRequest::Set`] takes.
    pub option: u32,
    /// SANE's name for it, such as `resolution`. Empty for some.
    pub name: String,
    pub title: String,
    pub description: String,
    /// The title of the group it is in, if the driver groups its options.
    pub group: Option<String>,
    pub kind: Kind,
    pub unit: Unit,
    /// How many numbers its value holds: 1, or a table's length.
    pub length: u32,
    pub limits: Limits,
    /// Its value, or none when inactive, unreadable or a button.
    pub value: Option<Value>,
    /// Whether it does anything with the other options as they are.
    pub active: bool,
    /// Whether [`ScannerRequest::Set`] may change it. A scanner's own buttons and
    /// sensors are options it may not.
    pub settable: bool,
    /// Whether [`ScannerRequest::SetAutomatic`] may set it.
    pub automatic: bool,
    /// Whether the driver calls it advanced.
    pub advanced: bool,
}

#[derive(Clone, Copy, Debug, JsonSchema, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Switch,
    Whole,
    Decimal,
    Text,
    Button,
}

#[derive(Clone, Copy, Debug, JsonSchema, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Unit {
    None,
    Pixels,
    Bits,
    Millimeters,
    Dpi,
    Percent,
    Microseconds,
}

/// The values an option takes.
#[derive(Clone, Debug, JsonSchema, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Limits {
    Any,
    /// `step` is 0 for any value between.
    Range {
        min: f64,
        max: f64,
        step: f64,
    },
    Numbers {
        values: Vec<f64>,
    },
    Texts {
        values: Vec<String>,
    },
}

#[derive(Clone, Debug, Deserialize, JsonSchema, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Value {
    Switch { on: bool },
    Numbers { values: Vec<f64> },
    Text { text: String },
}

/// A page on disk.
#[derive(Clone, Debug, JsonSchema, PartialEq, Serialize)]
pub struct Page {
    pub path: PathBuf,
    pub width: u32,
    pub height: u32,
}

/// Why the scanner did not do as asked, as the app words it.
#[derive(Clone, Copy, Debug, JsonSchema, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Trouble {
    /// SANE is not installed.
    NoSane,
    /// Another program is using the scanner.
    Busy,
    /// Paper is jammed in the feeder.
    Jammed,
    CoverOpen,
    /// This user may not use the scanner.
    AccessDenied,
    /// The scanner is off, unplugged or not answering.
    Unreachable,
    /// The scanner refuses the option's value, or a scan as set.
    Unsupported,
    /// Anything else.
    Other,
}

/// The JSON Schema of the protocol, for `wire/scanner.schema.json`.
pub fn schema() -> Schema {
    both_ways(
        "ScannerMessage",
        "A message between the Scanner app and `domicile-scanner`: a request, the service's reply to it, or an event.",
        |writing| vec![writing.subschema_for::<ScannerReply>(), writing.subschema_for::<ScannerEvent>()],
        |reading| vec![reading.subschema_for::<ScannerRequest>()],
    )
}
