//! TVs over the LAN: Miracast over Infrastructure (MS-MICE). A display
//! advertises `_display._tcp` over mDNS, which Avahi browses; a source tells
//! it, over TCP, that it is ready, and the display opens the RTSP session to
//! the source as it would over Wi-Fi Direct.

use std::collections::HashSet;
use std::io::{self, Write};
use std::net::{IpAddr, SocketAddr, TcpStream};
use std::time::Duration;

use zbus::export::ordered_stream::{join, OrderedStreamExt};
use zbus::MatchRule;
use zbus::OwnedObjectPath;
use zbus::{Connection, MessageStream, Proxy};

use crate::wfd::RTSP_PORT;

const AVAHI: &str = "org.freedesktop.Avahi";
const BROWSER: &str = "org.freedesktop.Avahi.ServiceBrowser";
const BUS: &str = "org.freedesktop.DBus";
const OWNER_CHANGED: &str = "NameOwnerChanged";
const SERVICE: &str = "_display._tcp";
/// Any interface, and IPv4: MICE displays take RTSP over IPv4.
const ANY_INTERFACE: i32 = -1;
const IPV4: i32 = 0;

const VERSION: u8 = 1;
const SOURCE_READY: u8 = 1;
const STOP_PROJECTION: u8 = 2;
const FRIENDLY_NAME: u8 = 0;
const RTSP_PORT_TLV: u8 = 2;
const SOURCE_ID: u8 = 3;

const CONNECT_WITHIN: Duration = Duration::from_secs(10);

#[derive(Debug, thiserror::Error)]
pub enum MiceError {
    #[error(transparent)]
    Bus(#[from] zbus::Error),
    #[error("mDNS isn't running on this computer (Avahi): {0}")]
    NoAvahi(zbus::Error),
    #[error("the TV is no longer on the network")]
    Gone,
    #[error("the TV didn't take the connection: {0}")]
    Unreachable(io::Error),
}

impl From<zbus::fdo::Error> for MiceError {
    fn from(error: zbus::fdo::Error) -> Self {
        MiceError::Bus(error.into())
    }
}

/// A display Avahi saw, by the service name it advertises.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Display {
    pub name: String,
    interface: i32,
    domain: String,
}

/// Browses `_display._tcp` until the bus hangs up, calling `changed` with the
/// displays each time one comes or goes. An Avahi that stops takes its
/// displays with it, and one that starts is asked to browse. `failed` hears
/// why Avahi doesn't browse.
pub fn find(
    connection: &Connection,
    changed: impl Fn(Vec<Display>),
    failed: impl Fn(&MiceError),
) -> Result<(), MiceError> {
    // Matched before the browser exists: Avahi may announce what it has
    // cached before a match on the browser's own path could be added.
    let items = MatchRule::builder()
        .msg_type(zbus::message::Type::Signal)
        .interface(BROWSER)
        .build()?;
    let owners = MatchRule::builder()
        .msg_type(zbus::message::Type::Signal)
        .sender(BUS)
        .interface(BUS)
        .member(OWNER_CHANGED)
        .add_arg(AVAHI)
        .build()?;
    // Joined in the order they were sent: a new Avahi may give its browser
    // the old one's path.
    let mut signals = join(
        zbus::block_on(MessageStream::for_match_rule(items, connection, None))?,
        zbus::block_on(MessageStream::for_match_rule(owners, connection, None))?,
    );
    let mut seen = Seen::default();
    let browsing = || match browse(connection) {
        Ok(browser) => {
            changed(Vec::new());
            Some(browser)
        }
        Err(why) => {
            failed(&why);
            None
        }
    };
    let mut browser = browsing();
    for message in std::iter::from_fn(|| zbus::block_on(signals.next())) {
        let message = message?;
        let header = message.header();
        let member = header.member().map(|member| member.to_string());
        if member.as_deref() == Some(OWNER_CHANGED) {
            let (_, _, owner): (String, String, String) = message.body().deserialize()?;
            if owner.is_empty() {
                browser = None;
                seen = Seen::default();
                changed(Vec::new());
            } else if browser.is_none() {
                browser = browsing();
            }
            continue;
        }
        let from = header.path().map(|path| path.as_str());
        if from.is_none() || from != browser.as_ref().map(|browser| browser.as_str()) {
            continue;
        }
        let item = message
            .body()
            .deserialize::<(i32, i32, String, String, String, u32)>();
        let (interface, _, name, _, domain, _) = match item {
            Ok(item) => item,
            Err(_) => continue,
        };
        let before = seen.listed();
        let display = Display {
            name,
            interface,
            domain,
        };
        match member.as_deref() {
            Some("ItemNew") => seen.came(display),
            Some("ItemRemove") => seen.went(&display),
            _ => continue,
        }
        let listed = seen.listed();
        if listed != before {
            changed(listed);
        }
    }
    Ok(())
}

/// Asks Avahi to browse for displays. Returns the browser its signals come
/// from.
fn browse(connection: &Connection) -> Result<OwnedObjectPath, MiceError> {
    let server = zbus::block_on(Proxy::new(
        connection,
        AVAHI,
        "/",
        "org.freedesktop.Avahi.Server",
    ))
    .map_err(MiceError::NoAvahi)?;
    zbus::block_on(server.call(
        "ServiceBrowserNew",
        &(ANY_INTERFACE, IPV4, SERVICE, "", 0u32),
    ))
    .map_err(MiceError::NoAvahi)
}

/// The displays Avahi has announced and not taken back.
#[derive(Default)]
struct Seen(HashSet<Display>);

impl Seen {
    fn came(&mut self, display: Display) {
        self.0.insert(display);
    }

    fn went(&mut self, display: &Display) {
        self.0.remove(display);
    }

    /// Each name once, though Avahi announces a TV on every network that
    /// reaches it.
    fn listed(&self) -> Vec<Display> {
        let mut listed: Vec<Display> = self.0.iter().cloned().collect();
        listed.sort_by(|a, b| {
            (&a.name, a.interface, &a.domain).cmp(&(&b.name, b.interface, &b.domain))
        });
        listed.dedup_by(|a, b| a.name == b.name);
        listed
    }
}

/// `ResolveService`'s reply: interface, protocol, name, type, domain, host,
/// address protocol, address, port, TXT records, flags.
type Resolved = (
    i32,
    i32,
    String,
    String,
    String,
    String,
    i32,
    String,
    u16,
    Vec<Vec<u8>>,
    u32,
);

/// Where `display` takes MICE connections.
fn resolve(connection: &Connection, display: &Display) -> Result<SocketAddr, MiceError> {
    let server = zbus::block_on(Proxy::new(
        connection,
        AVAHI,
        "/",
        "org.freedesktop.Avahi.Server",
    ))?;
    let resolved: Resolved = zbus::block_on(server.call(
        "ResolveService",
        &(
            display.interface,
            IPV4,
            &display.name,
            SERVICE,
            &display.domain,
            IPV4,
            0u32,
        ),
    ))
    .map_err(|_| MiceError::Gone)?;
    let address: IpAddr = resolved.7.parse().map_err(|_| MiceError::Gone)?;
    Ok(SocketAddr::new(address, resolved.8))
}

/// A display that was told this source is ready.
pub struct Announced {
    stream: TcpStream,
    id: [u8; 16],
    name: String,
    /// This computer's address, as the display reaches it.
    pub local: IpAddr,
}

/// Tells `display` that this source, named `name`, is ready for it to open
/// RTSP to.
pub fn announce(
    connection: &Connection,
    display: &Display,
    name: &str,
) -> Result<Announced, MiceError> {
    let address = resolve(connection, display)?;
    let mut stream =
        TcpStream::connect_timeout(&address, CONNECT_WITHIN).map_err(MiceError::Unreachable)?;
    let local = stream.local_addr().map_err(MiceError::Unreachable)?.ip();
    let id = source_id();
    stream
        .write_all(&source_ready(name, &id))
        .map_err(MiceError::Unreachable)?;
    Ok(Announced {
        stream,
        id,
        name: name.to_string(),
        local,
    })
}

impl Drop for Announced {
    fn drop(&mut self) {
        let _ = self
            .stream
            .write_all(&stop_projection(&self.name, &self.id));
    }
}

/// A random id for this cast.
fn source_id() -> [u8; 16] {
    let mut id = [0u8; 16];
    // SAFETY: `getrandom` writes at most `id.len()` bytes into `id`.
    let written = unsafe { libc::getrandom(id.as_mut_ptr().cast(), id.len(), 0) };
    if written != id.len() as isize {
        // Any id will do: it only tells this source's casts apart.
        id[..8].copy_from_slice(&std::process::id().to_be_bytes().repeat(2));
    }
    id
}

fn tlv(kind: u8, value: &[u8]) -> Vec<u8> {
    let length = u16::try_from(value.len()).unwrap_or(u16::MAX);
    [&[kind][..], &length.to_be_bytes(), value].concat()
}

/// The friendly name, which MICE carries as UTF-16LE.
fn utf16(text: &str) -> Vec<u8> {
    text.encode_utf16().flat_map(u16::to_le_bytes).collect()
}

fn message(command: u8, tlvs: &[Vec<u8>]) -> Vec<u8> {
    let body = tlvs.concat();
    let size = u16::try_from(4 + body.len()).unwrap_or(u16::MAX);
    [&size.to_be_bytes()[..], &[VERSION, command], &body].concat()
}

fn source_ready(name: &str, id: &[u8; 16]) -> Vec<u8> {
    message(
        SOURCE_READY,
        &[
            tlv(FRIENDLY_NAME, &utf16(name)),
            tlv(RTSP_PORT_TLV, &RTSP_PORT.to_be_bytes()),
            tlv(SOURCE_ID, id),
        ],
    )
}

fn stop_projection(name: &str, id: &[u8; 16]) -> Vec<u8> {
    message(
        STOP_PROJECTION,
        &[tlv(FRIENDLY_NAME, &utf16(name)), tlv(SOURCE_ID, id)],
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    use std::os::unix::net::UnixStream;
    use std::sync::mpsc::{channel, Sender};

    use zbus::connection::Builder;
    use zbus::ObjectPath;

    const BROWSER_PATH: &str = "/Client1/ServiceBrowser1";

    /// Avahi's server, which says each time it is asked to browse.
    struct Avahi(Sender<()>);

    #[zbus::interface(name = "org.freedesktop.Avahi.Server")]
    impl Avahi {
        fn service_browser_new(
            &self,
            _interface: i32,
            _protocol: i32,
            _service: String,
            _domain: String,
            _flags: u32,
        ) -> ObjectPath<'static> {
            self.0.send(()).expect("the test listens");
            ObjectPath::try_from(BROWSER_PATH).expect("a path")
        }
    }

    /// Says on `bus`, as its daemon would, that Avahi went from the unique
    /// name `old` to `new`.
    fn avahi_moved(bus: &Connection, old: &str, new: &str) {
        let moved = zbus::Message::signal("/org/freedesktop/DBus", BUS, OWNER_CHANGED)
            .sender(BUS)
            .build(&(AVAHI, old, new))
            .expect("a signal");
        zbus::block_on(bus.send(&moved)).expect("sent");
    }

    fn announced(bus: &Connection, name: &str) {
        zbus::block_on(bus.emit_signal(
            None::<()>,
            BROWSER_PATH,
            BROWSER,
            "ItemNew",
            &(2, IPV4, name, SERVICE, "local", 0u32),
        ))
        .expect("sent");
    }

    #[test]
    fn tvs_are_found_by_an_avahi_that_starts_late_and_one_that_restarts() {
        const SOON: Duration = Duration::from_secs(20);
        let (browse, browsed) = channel();
        let absent = Avahi(browse.clone());
        let (ours, theirs) = UnixStream::pair().expect("a connection");
        let bus = std::thread::spawn(move || {
            zbus::block_on(
                Builder::unix_stream(theirs)
                    .server(zbus::Guid::generate())
                    .p2p()
                    // Only a connection that serves something refuses a call
                    // to what it does not.
                    .serve_at("/absent", absent)
                    .build(),
            )
            .expect("the bus serves")
        });
        let connection =
            zbus::block_on(Builder::unix_stream(ours).p2p().build()).expect("the finder connects");
        let bus = bus.join().expect("the bus serves");
        let (found, displays) = channel();
        let (failing, failures) = channel();
        std::thread::spawn(move || {
            let _ = find(
                &connection,
                |displays| {
                    let names: Vec<String> = displays.into_iter().map(|tv| tv.name).collect();
                    found.send(names).expect("the test listens");
                },
                |why| failing.send(why.to_string()).expect("the test listens"),
            );
        });
        let next = || displays.recv_timeout(SOON).expect("the TVs are listed");

        let why = failures.recv_timeout(SOON).expect("it says why");
        assert!(why.contains("mDNS isn't running"), "{why}");
        zbus::block_on(bus.object_server().at("/", Avahi(browse))).expect("Avahi serves");
        avahi_moved(&bus, "", ":1.4");
        browsed.recv_timeout(SOON).expect("the late Avahi is asked");
        announced(&bus, "Bedroom");
        assert_eq!(next(), [""; 0]);
        assert_eq!(next(), ["Bedroom"]);

        avahi_moved(&bus, ":1.4", "");
        assert_eq!(next(), [""; 0]);
        avahi_moved(&bus, "", ":1.9");
        browsed.recv_timeout(SOON).expect("the new Avahi is asked");
        announced(&bus, "Living Room");
        assert_eq!(next(), [""; 0]);
        assert_eq!(next(), ["Living Room"]);
    }

    #[test]
    fn a_tv_on_two_networks_is_listed_once_until_both_lose_it() {
        let on = |interface| Display {
            name: "Living Room".into(),
            interface,
            domain: "local".into(),
        };
        let mut seen = Seen::default();
        seen.came(on(2));
        seen.came(on(3));
        assert_eq!(seen.listed(), [on(2)]);

        seen.went(&on(2));
        assert_eq!(seen.listed(), [on(3)]);

        seen.went(&on(3));
        assert_eq!(seen.listed(), []);
    }

    #[test]
    fn says_the_source_is_ready_on_the_rtsp_port() {
        let id = [7; 16];

        let ready = source_ready("Ab", &id);

        assert_eq!(
            ready,
            [
                &[0x00, 0x23, VERSION, SOURCE_READY][..],
                &[FRIENDLY_NAME, 0x00, 0x04, b'A', 0, b'b', 0],
                &[RTSP_PORT_TLV, 0x00, 0x02, 0x1c, 0x44],
                &[SOURCE_ID, 0x00, 0x10],
                &id,
            ]
            .concat()
        );
    }

    #[test]
    fn stops_by_the_same_id() {
        let stop = stop_projection("A", &[1; 16]);

        assert_eq!(&stop[2..4], &[VERSION, STOP_PROJECTION]);
        assert_eq!(
            usize::from(u16::from_be_bytes([stop[0], stop[1]])),
            stop.len()
        );
        assert!(stop.ends_with(&[1; 16]));
    }
}
