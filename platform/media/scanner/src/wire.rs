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
    /// Makes the PNG at `from`, a scanned page, into a new one, kept as
    /// scanned ones are.
    Develop {
        from: PathBuf,
        recipe: Recipe,
        /// The most pixels a side, for a preview. The page's own size if
        /// unset.
        longest: Option<u32>,
    },
    /// Finds the pages and photos in the PNG at `from`, a scan of the glass
    /// at `dpi`.
    FindThings { from: PathBuf, dpi: f64 },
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
    Developed {
        page: Page,
        /// The colors [`Levels`] change, before they did.
        histogram: Histogram,
        /// Whether nothing is on the page.
        blank: bool,
    },
    /// Each thing on the glass, from the top down. Empty when nothing tells
    /// it from the lid.
    Things {
        areas: Vec<Area>,
    },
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

/// How to make a page from what the scanner sent. What is left out changes
/// nothing.
#[derive(Clone, Debug, Deserialize, JsonSchema, PartialEq)]
#[serde(default)]
pub struct Recipe {
    /// The detail the page was scanned at, which sizes the filters.
    pub dpi: f64,
    pub area: Area,
    /// Turned after it is cut out, and mirrored before it is turned.
    pub turns: Turns,
    pub mirror: bool,
    /// Whether light and dark change places, as a film negative needs.
    pub negative: bool,
    pub fix: Fix,
    /// From -100 to 100, as `contrast` and `saturation` are.
    pub brightness: f32,
    pub contrast: f32,
    pub saturation: f32,
    /// Degrees.
    pub hue: f32,
    pub levels: LevelsByColor,
    /// From 0 to 100, as `soften`, `specks` and `grain` are.
    pub sharpen: f32,
    pub soften: f32,
    /// Removes specks.
    pub specks: f32,
    /// Evens out film grain.
    pub grain: f32,
    /// The printed dots an inch to blur away, such as a magazine's 133. 0
    /// for none.
    pub dots_per_inch: f64,
    /// Lightens the shadow of a book's fold.
    pub even_fold: bool,
    /// Turns the dark gap round a page white.
    pub whiten_edges: bool,
    pub colors: Colors,
    /// The color that reads as paper in gray and in black and white.
    pub leave_out: Dropout,
    /// In black and white, what is darker turns black, in percent.
    pub black_below: f32,
    /// In black and white, whether grays turn to dots.
    pub dither: bool,
    /// Whether the file keeps 16 bits a sample.
    pub deep: bool,
}

impl Default for Recipe {
    fn default() -> Self {
        Self {
            dpi: 300.0,
            area: Area::default(),
            turns: Turns::None,
            mirror: false,
            negative: false,
            fix: Fix::Off,
            brightness: 0.0,
            contrast: 0.0,
            saturation: 0.0,
            hue: 0.0,
            levels: LevelsByColor::default(),
            sharpen: 0.0,
            soften: 0.0,
            specks: 0.0,
            grain: 0.0,
            dots_per_inch: 0.0,
            even_fold: false,
            whiten_edges: false,
            colors: Colors::Color,
            leave_out: Dropout::None,
            black_below: 50.0,
            dither: false,
            deep: false,
        }
    }
}

/// A box on a page, in shares of its width and height, turned about the
/// box's middle.
#[derive(Clone, Copy, Debug, Deserialize, JsonSchema, PartialEq, Serialize)]
pub struct Area {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    /// Degrees clockwise.
    pub angle: f64,
}

/// Quarter turns clockwise.
#[derive(Clone, Copy, Debug, Deserialize, JsonSchema, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Turns {
    None,
    Right,
    Half,
    Left,
}

/// Stretches faded tones, each color by itself.
#[derive(Clone, Copy, Debug, Deserialize, JsonSchema, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Fix {
    Off,
    /// Turns gray paper white.
    Paper,
    Picture,
}

/// The tones of all the colors together, then of each.
#[derive(Clone, Copy, Debug, Default, Deserialize, JsonSchema, PartialEq)]
#[serde(default)]
pub struct LevelsByColor {
    pub all: Levels,
    pub red: Levels,
    pub green: Levels,
    pub blue: Levels,
}

/// What turns black and white, from 0 to 1, and how light the middle is.
#[derive(Clone, Copy, Debug, Deserialize, JsonSchema, PartialEq)]
pub struct Levels {
    pub black: f32,
    /// 1 leaves the middle; more lightens it.
    pub gamma: f32,
    pub white: f32,
}

impl Default for Levels {
    fn default() -> Self {
        Self {
            black: 0.0,
            gamma: 1.0,
            white: 1.0,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, JsonSchema, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Colors {
    Color,
    Gray,
    BlackAndWhite,
}

/// A color that reads as paper.
#[derive(Clone, Copy, Debug, Deserialize, JsonSchema, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Dropout {
    None,
    Red,
    Green,
    Blue,
}

/// How many pixels have each of the 256 values of each color.
#[derive(Clone, Debug, JsonSchema, PartialEq, Serialize)]
pub struct Histogram {
    pub red: Vec<u32>,
    pub green: Vec<u32>,
    pub blue: Vec<u32>,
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
