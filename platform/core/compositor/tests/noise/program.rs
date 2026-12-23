//! A program on the session bus that calls everything the desktop serves.
//!
//! It learns each method's arguments by asking the desktop to describe
//! itself, so new methods are covered as they are written. It also is a tray
//! item with a menu, and answers what the desktop asks of it at random.

use std::collections::BTreeSet;
use std::os::fd::OwnedFd;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use test_noise::{text, words_in, Random};
use zbus::export::ordered_stream::OrderedStreamExt;
use zbus::message::{Flags, Type};
use zbus::{Array, Connection, Dict, Message, MessageStream, ObjectPath, Structure, Variant};

/// The names the desktop owns that a program may call.
pub const SERVED: [&str; 4] = [
    "org.freedesktop.Notifications",
    "org.freedesktop.ScreenSaver",
    "org.kde.StatusNotifierWatcher",
    "org.freedesktop.impl.portal.desktop.domicile",
];

/// The names the desktop asks things of, which this program answers for. The
/// first is the portal's front, the only one the desktop's own portal answers.
pub const ANSWERED: [&str; 4] = [
    "org.freedesktop.portal.Desktop",
    "org.freedesktop.impl.portal.PermissionStore",
    "org.freedesktop.login1",
    "org.freedesktop.Accounts",
];

/// Where a hint's name says its type, for values the desktop reads further.
const TYPED: [(&str, &str); 46] = [
    ("image-data", "(iiibiiay)"),
    ("image_data", "(iiibiiay)"),
    ("icon_data", "(iiibiiay)"),
    ("image-path", "s"),
    ("image_path", "s"),
    ("urgency", "y"),
    ("resident", "b"),
    ("transient", "b"),
    ("desktop-entry", "s"),
    ("sender-pid", "x"),
    ("category", "s"),
    ("x-kde-origin-name", "s"),
    ("x", "i"),
    ("y", "i"),
    ("types", "u"),
    ("sources", "u"),
    ("multiple", "b"),
    ("cursor_mode", "u"),
    ("persist_mode", "u"),
    ("restore_data", "(suv)"),
    ("devices", "u"),
    ("capabilities", "u"),
    ("handle_token", "s"),
    ("session_handle_token", "s"),
    ("modal", "b"),
    ("interactive", "b"),
    ("filters", "a(sa(us))"),
    ("current_filter", "(sa(us))"),
    ("choices", "a(ssa(ss)s)"),
    ("current_name", "s"),
    ("current_folder", "ay"),
    ("current_file", "ay"),
    ("files", "aay"),
    ("activation_token", "s"),
    ("shortcuts", "a(sa{sv})"),
    ("description", "s"),
    ("preferred_trigger", "s"),
    ("mime_types", "as"),
    ("addresses", "as"),
    ("attachment_fds", "ah"),
    ("icon", "v"),
    ("title", "s"),
    ("body", "s"),
    ("buttons", "aa{sv}"),
    ("reason", "s"),
    ("commandline", "as"),
];

/// What a tray item and its menu say when asked, by property.
const TRAY: [(&str, &str); 22] = [
    ("Category", "s"),
    ("Id", "s"),
    ("Title", "s"),
    ("Status", "s"),
    ("WindowId", "i"),
    ("IconName", "s"),
    ("IconThemePath", "s"),
    ("IconPixmap", "a(iiay)"),
    ("OverlayIconName", "s"),
    ("OverlayIconPixmap", "a(iiay)"),
    ("AttentionIconName", "s"),
    ("AttentionIconPixmap", "a(iiay)"),
    ("AttentionMovieName", "s"),
    ("ToolTip", "(sa(iiay)ss)"),
    ("ItemIsMenu", "b"),
    ("Menu", "o"),
    ("Version", "u"),
    ("TextDirection", "s"),
    ("PlaybackStatus", "s"),
    ("Metadata", "a{sv}"),
    ("CanPlay", "b"),
    ("Position", "x"),
];

/// Types a value of no known type takes.
const ANY: [&str; 26] = [
    "y",
    "b",
    "n",
    "q",
    "i",
    "u",
    "x",
    "t",
    "d",
    "s",
    "o",
    "g",
    "h",
    "v",
    "as",
    "ay",
    "aay",
    "a{sv}",
    "(iiibiiay)",
    "a(iiay)",
    "(sa{sv})",
    "a(sa(us))",
    "(uu)",
    "(suv)",
    "av",
    "a{sa{sv}}",
];

/// How deep a value nests. D-Bus allows no more than 32 lists and 32 structs.
const DEEPEST: usize = 12;

/// A method or a signal the desktop has.
#[derive(Clone, Debug)]
struct Member {
    destination: &'static str,
    path: String,
    interface: String,
    name: String,
    /// Its arguments' types, put together.
    takes: String,
}

/// Everything a program can say on the bus.
pub struct Program {
    random: Random,
    connection: Connection,
    members: Vec<Member>,
    words: Vec<String>,
    /// Paths a request or a session was opened under, or is.
    handles: Vec<String>,
}

impl Program {
    /// One on `connection`, which can already call the desktop's names.
    pub fn on(connection: Connection, seed: u64) -> Program {
        let mut members = Vec::new();
        for destination in SERVED {
            describe(&connection, destination, "/", &mut members);
        }
        assert!(
            members.len() > 60,
            "the desktop describes what it serves, not {} methods",
            members.len()
        );
        let mut words: BTreeSet<String> = words_in(include_str!("../../src/notifications.rs"));
        words.extend(words_in(include_str!("../../src/tray.rs")));
        words.extend(words_in(include_str!("../../../host/src/tray.rs")));
        words.extend(TYPED.iter().chain(&TRAY).map(|(name, _)| name.to_string()));
        words.extend(connection.unique_name().map(|name| name.to_string()));
        Program {
            random: Random::seeded(seed),
            connection,
            members,
            words: words.into_iter().collect(),
            handles: Vec::new(),
        }
    }

    /// Send `count` messages. Errors are the desktop's answer, so none ends
    /// this but the bus going away.
    pub fn say(&mut self, count: usize) -> zbus::Result<()> {
        for _ in 0..count {
            let message = match self.random.below(10) {
                0 => self.signal(),
                1 => self.property(),
                2 => self.item(),
                _ => self.call(),
            };
            // A name or a value the bus itself refuses never gets there.
            if let Ok(message) = message {
                zbus::block_on(self.connection.send(&message))?;
            }
        }
        Ok(())
    }

    fn call(&mut self) -> zbus::Result<Message> {
        let member = self.members[self.random.below(self.members.len())].clone();
        let takes = match self.random.below(50) {
            0 => self.random.of(&ANY).to_string(),
            1 => String::new(),
            _ => member.takes,
        };
        let path = match self.random.below(12) {
            0 | 1 if !self.handles.is_empty() => self.handle(),
            2 => path(&mut self.random),
            _ => member.path,
        };
        self.to(
            member.destination,
            &path,
            &member.interface,
            &member.name,
            &takes,
        )
    }

    /// A request or session closed, or a property asked for or set.
    fn property(&mut self) -> zbus::Result<Message> {
        let member = self.members[self.random.below(self.members.len())].clone();
        if self.random.chance(50) && !self.handles.is_empty() {
            let handle = self.handle();
            let interface = self.random.of(&[
                "org.freedesktop.impl.portal.Request",
                "org.freedesktop.impl.portal.Session",
            ]);
            return self.to(member.destination, &handle, interface, "Close", "");
        }
        let (name, takes) = self
            .random
            .of(&[("Get", "ss"), ("GetAll", "s"), ("Set", "ssv")]);
        self.to(
            member.destination,
            &member.path,
            "org.freedesktop.DBus.Properties",
            name,
            takes,
        )
    }

    /// A tray item come or gone.
    fn item(&mut self) -> zbus::Result<Message> {
        let service = match self.random.below(4) {
            0 => text(&mut self.random, &self.words),
            1 => path(&mut self.random),
            _ => format!("/item{}", self.random.below(8)),
        };
        Message::method_call("/StatusNotifierWatcher", "RegisterStatusNotifierItem")
            .destination("org.kde.StatusNotifierWatcher")
            .interface("org.kde.StatusNotifierWatcher")
            .build(&service)
    }

    /// What a tray item, its menu or a player says changed.
    fn signal(&mut self) -> zbus::Result<Message> {
        let (interface, name, says) = self.random.of(&[
            ("org.kde.StatusNotifierItem", "NewIcon", ""),
            ("org.kde.StatusNotifierItem", "NewTitle", ""),
            ("org.kde.StatusNotifierItem", "NewStatus", "s"),
            ("org.kde.StatusNotifierItem", "NewToolTip", ""),
            ("org.kde.StatusNotifierItem", "NewMenu", ""),
            ("org.kde.StatusNotifierItem", "NewIconThemePath", "s"),
            ("com.canonical.dbusmenu", "LayoutUpdated", "ui"),
            ("org.freedesktop.login1.Manager", "PrepareForSleep", "b"),
            ("org.freedesktop.login1.Session", "Lock", ""),
            ("org.freedesktop.login1.Session", "PauseDevice", "uus"),
            (
                "com.canonical.dbusmenu",
                "ItemsPropertiesUpdated",
                "a(ia{sv})a(ias)",
            ),
            (
                "org.freedesktop.DBus.Properties",
                "PropertiesChanged",
                "sa{sv}as",
            ),
            ("org.freedesktop.DBus", "NameOwnerChanged", "sss"),
            ("org.freedesktop.portal.Session", "Closed", "a{sv}"),
        ]);
        let says = match self.random.below(8) {
            0 => self.random.of(&ANY),
            _ => says,
        };
        let from = format!("/item{}", self.random.below(8));
        let body = self.body(says)?;
        sent(
            Message::signal(from.as_str(), interface, name),
            body.as_ref(),
        )
    }

    fn to(
        &mut self,
        destination: &str,
        path: &str,
        interface: &str,
        name: &str,
        takes: &str,
    ) -> zbus::Result<Message> {
        let body = self.body(takes)?;
        let message = Message::method_call(path, name)
            .destination(destination)
            .interface(interface)
            .with_flags(Flags::NO_AUTO_START);
        sent(message, body.as_ref())
    }

    fn body(&mut self, takes: &str) -> zbus::Result<Option<Structure<'static>>> {
        let mut said = Said {
            random: &mut self.random,
            words: &self.words,
            handles: &mut self.handles,
            named: &TYPED,
        };
        said.body(takes)
    }

    fn handle(&mut self) -> String {
        self.handles[self.random.below(self.handles.len())].clone()
    }

    /// Answer what the desktop asks this program, until `over`.
    pub fn answer(&self, seed: u64, over: Arc<AtomicBool>) {
        let mut stream = MessageStream::from(&self.connection);
        let connection = self.connection.clone();
        let words = self.words.clone();
        let mut random = Random::seeded(seed);
        std::thread::spawn(move || {
            let mut handles = Vec::new();
            while !over.load(Ordering::Relaxed) {
                let Some(Ok(message)) = zbus::block_on(stream.next()) else {
                    return;
                };
                let header = message.header();
                if header.message_type() != Type::MethodCall {
                    continue;
                }
                let says = match header.member().map(|name| name.to_string()).as_deref() {
                    _ if random.chance(8) => random.of(&ANY),
                    Some("GetAll") => "a{sv}",
                    Some("Get") => "v",
                    Some("GetLayout") => "u(ia{sv}av)",
                    Some("GetGroupProperties") => "a(ia{sv})",
                    Some("AboutToShow") => "b",
                    Some("Lookup") => "a{sas}v",
                    Some("GetSessionByPID" | "GetSession" | "FindUserById") => "o",
                    Some("Inhibit") => "h",
                    Some("TakeDevice") => "hb",
                    _ => "",
                };
                // Some are never answered.
                if random.chance(4) {
                    continue;
                }
                let body = Said {
                    random: &mut random,
                    words: &words,
                    handles: &mut handles,
                    named: &TRAY,
                }
                .body(says);
                let answer =
                    body.and_then(|body| sent(Message::method_return(&header), body.as_ref()));
                if let Ok(answer) = answer {
                    if zbus::block_on(connection.send(&answer)).is_err() {
                        return;
                    }
                }
            }
        });
    }
}

/// `message` with `body`, or none.
fn sent(
    message: zbus::message::Builder<'_>,
    body: Option<&Structure<'static>>,
) -> zbus::Result<Message> {
    match body {
        Some(body) => message.build(body),
        None => message.build(&()),
    }
}

/// Values of D-Bus types.
struct Said<'a> {
    random: &'a mut Random,
    words: &'a [String],
    handles: &'a mut Vec<String>,
    /// The types of the entries of an `a{sv}`, by name.
    named: &'a [(&'static str, &'static str)],
}

impl Said<'_> {
    fn body(&mut self, takes: &str) -> zbus::Result<Option<Structure<'static>>> {
        let mut built = Structure::builder();
        for each in split(takes) {
            built = built.append_field(self.value(each, 0)?);
        }
        match takes.is_empty() {
            true => Ok(None),
            false => Ok(Some(built.build()?)),
        }
    }

    fn value(&mut self, of: &str, depth: usize) -> zbus::Result<Variant<'static>> {
        let whole = self.random.whole();
        Ok(match of.as_bytes()[0] {
            b'y' => Variant::U8(whole as u8),
            b'b' => Variant::Bool(whole % 2 == 0),
            b'n' => Variant::I16(whole as i16),
            b'q' => Variant::U16(whole as u16),
            b'i' => Variant::I32(whole as i32),
            b'u' => Variant::U32(whole as u32),
            b'x' => Variant::I64(whole),
            b't' => Variant::U64(whole as u64),
            b'd' => Variant::F64(self.number()),
            b's' => Variant::Str(self.text().into()),
            b'g' => Variant::Signature(self.random.of(&ANY).try_into().expect("a type")),
            b'o' => Variant::ObjectPath(ObjectPath::try_from(self.path())?),
            b'h' => Variant::Fd(self.file().into()),
            b'v' => {
                let of = match depth < DEEPEST {
                    true => self.random.of(&ANY),
                    false => "i",
                };
                Variant::Variant(Box::new(self.value(of, depth + 1)?))
            }
            b'(' => {
                let mut built = Structure::builder();
                for each in split(&of[1..of.len() - 1]) {
                    built = built.append_field(self.value(each, depth + 1)?);
                }
                self.picture(of, built.build()?.into())?
            }
            b'a' if of.as_bytes()[1] == b'{' => self.entries(&of[2..of.len() - 1], depth)?,
            b'a' => self.list(&of[1..], depth)?,
            other => panic!("no D-Bus type {}", char::from(other)),
        })
    }

    fn list(&mut self, of: &str, depth: usize) -> zbus::Result<Variant<'static>> {
        let count = match (depth < DEEPEST, of) {
            (false, _) => 0,
            // The bus drops a program that sends more than a few files.
            (true, "h") => self.random.below(3),
            (true, "y") => self.random.of(&[0usize, 1, 3, 4, 16, 64, 65, 5000]),
            (true, _) => self.random.of(&[0usize, 1, 1, 2, 3, 40]),
        };
        // Lists of lists would grow without end.
        let count = if depth > 2 { count.min(3) } else { count };
        let mut list = Array::new(&of.try_into().expect("a type"));
        for _ in 0..count {
            list.append(self.value(of, depth + 1)?)?;
        }
        Ok(Variant::Array(list))
    }

    fn entries(&mut self, of: &str, depth: usize) -> zbus::Result<Variant<'static>> {
        let types = split(of);
        let mut entries = Dict::new(
            &types[0].try_into().expect("a type"),
            &types[1].try_into().expect("a type"),
        );
        let count = match depth {
            0..2 => self.random.of(&[0usize, 1, 3, 8, 20]),
            2..DEEPEST => self.random.below(3),
            _ => 0,
        };
        for _ in 0..count {
            let named = types == ["s", "v"] && self.random.chance(85);
            let (key, value) = match named {
                true => {
                    let (name, of) = self.random.of(self.named);
                    let of = match self.random.chance(90) {
                        true => of,
                        false => self.random.of(&ANY),
                    };
                    let value = self.value(of, depth + 1)?;
                    (Variant::from(name), Variant::Variant(Box::new(value)))
                }
                false => (
                    self.value(types[0], depth + 1)?,
                    self.value(types[1], depth + 1)?,
                ),
            };
            entries.append(key, value)?;
        }
        Ok(Variant::Dict(entries))
    }

    /// `made`, or a picture that is nearly right when it is one: its size and
    /// its bytes agree but for a little.
    fn picture(&mut self, of: &str, made: Variant<'static>) -> zbus::Result<Variant<'static>> {
        if !matches!(of, "(iiibiiay)" | "(iiay)") || self.random.chance(20) {
            return Ok(made);
        }
        let width = self.random.of(&[0i32, 1, 2, 16, 33]);
        let height = self.random.of(&[0i32, 1, 2, 16, 33]);
        let alpha = self.random.chance(50);
        let channels = if alpha || of == "(iiay)" { 4 } else { 3 };
        let stride = width * channels + self.random.of(&[0i32, 0, 1, 2, -1]);
        let bytes = i64::from(stride) * i64::from(height) + self.random.of(&[0i64, 0, 0, -1, 1]);
        let bytes = vec![self.random.bits() as u8; bytes.max(0) as usize];
        let built = match of {
            "(iiay)" => Structure::from((width, height, bytes)),
            _ => Structure::from((
                width,
                height,
                stride,
                alpha,
                self.random.of(&[8i32, 8, 8, 16, 0]),
                self.random.of(&[channels, channels, channels, 0, 1, 5]),
                bytes,
            )),
        };
        Ok(built.into())
    }

    /// One that D-Bus carries, which is any but a NUL.
    fn text(&mut self) -> String {
        match self.random.below(10) {
            0 if !self.handles.is_empty() => {
                self.handles[self.random.below(self.handles.len())].clone()
            }
            1 => self.random.below(6).to_string(),
            _ => text(self.random, self.words).replace('\0', ""),
        }
    }

    fn path(&mut self) -> String {
        if !self.handles.is_empty() && self.random.chance(40) {
            return self.handles[self.random.below(self.handles.len())].clone();
        }
        let made = path(self.random);
        self.handles.push(made.clone());
        if self.handles.len() > 40 {
            self.handles.remove(0);
        }
        made
    }

    fn number(&mut self) -> f64 {
        match self.random.below(8) {
            0 => self
                .random
                .of(&[f64::NAN, f64::INFINITY, f64::NEG_INFINITY]),
            _ => self.random.number(),
        }
    }

    /// A file of any kind: one that never ends, holds nothing, or can't be
    /// read or mapped.
    fn file(&mut self) -> OwnedFd {
        let name = self.random.of(&[
            "/dev/null",
            "/dev/zero",
            "/",
            "/proc/self/maps",
            "/etc/passwd",
        ]);
        std::fs::File::open(name)
            .or_else(|_| std::fs::File::open("/dev/null"))
            .expect("a file opens")
            .into()
    }
}

/// The path of a request, a session or an item.
fn path(random: &mut Random) -> String {
    let kind = random.of(&["request", "session"]);
    match random.below(12) {
        0 => "/".to_string(),
        1 => "/org/freedesktop/portal/desktop".to_string(),
        2 => format!("/{}", "a/".repeat(random.below(80)) + "a"),
        3 => format!("/item{}", random.below(8)),
        _ => format!(
            "/org/freedesktop/portal/desktop/{kind}/1_1/t{}",
            random.below(30)
        ),
    }
}

/// The complete types in `types`, one after another.
fn split(types: &str) -> Vec<&str> {
    let mut each = Vec::new();
    let mut start = 0;
    let mut open = 0;
    for (at, byte) in types.bytes().enumerate() {
        match byte {
            b'(' | b'{' => open += 1,
            b')' | b'}' => open -= 1,
            _ => {}
        }
        if open == 0 && byte != b'a' {
            each.push(&types[start..=at]);
            start = at + 1;
        }
    }
    each
}

/// Every method under `path`, as `destination` describes itself.
fn describe(
    connection: &Connection,
    destination: &'static str,
    path: &str,
    members: &mut Vec<Member>,
) {
    let answer = zbus::block_on(connection.call_method(
        Some(destination),
        path,
        Some("org.freedesktop.DBus.Introspectable"),
        "Introspect",
        &(),
    ));
    let Ok(answer) = answer else {
        return;
    };
    let xml: String = answer.body().deserialize().expect("a description is text");
    let mut interface = String::new();
    let mut method: Option<Member> = None;
    // What is under a node is described with it, and again by itself.
    let mut nested = 0;
    for tag in xml.split('<').skip(1) {
        let named = |wanted: &str| {
            tag.split_once(&format!(" {wanted}=\""))
                .and_then(|(_, rest)| rest.split_once('"'))
                .map(|(value, _)| value.to_string())
                .unwrap_or_default()
        };
        let closed = tag.contains("/>");
        if tag.starts_with("/node") {
            nested -= 1;
        } else if tag.starts_with("node") {
            nested += 1;
            if nested == 2 {
                let child = format!("{}/{}", path.trim_end_matches('/'), named("name"));
                describe(connection, destination, &child, members);
            }
            nested -= i32::from(closed);
        }
        if nested != 1 {
            continue;
        }
        match tag.split([' ', '>', '/']).next().unwrap_or_default() {
            "interface" => interface = named("name"),
            // Every object has these, and the bus library answers them.
            "method" if !interface.starts_with("org.freedesktop.DBus.") => {
                let made = Member {
                    destination,
                    path: path.to_string(),
                    interface: interface.clone(),
                    name: named("name"),
                    takes: String::new(),
                };
                match closed {
                    true => members.push(made),
                    false => method = Some(made),
                }
            }
            "arg" if named("direction") == "in" => {
                if let Some(method) = &mut method {
                    method.takes += &named("type");
                }
            }
            _ if tag.starts_with("/method") => members.extend(method.take()),
            _ => {}
        }
    }
}
