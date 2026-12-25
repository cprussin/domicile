//! TVs over Wi-Fi Direct, through NetworkManager's `WifiP2P` devices: finding
//! the peers that are displays, and connecting to one.
//!
//! NetworkManager does Wi-Fi Direct only through `wpa_supplicant`; under
//! `iwd` it has no P2P device, and [`keep_finding`] says so.

use std::cell::Cell;
use std::collections::HashMap;
use std::convert::Infallible;
use std::net::{IpAddr, Ipv4Addr};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::time::{Duration, Instant};

use zbus::export::ordered_stream::OrderedStreamExt;
use zbus::{Connection, MatchRule, MessageStream, Proxy};
use zbus::{OwnedObjectPath, OwnedVariant, Variant};

use crate::wfd;

const NM: &str = "org.freedesktop.NetworkManager";
const NM_PATH: &str = "/org/freedesktop/NetworkManager";
const DEVICE: &str = "org.freedesktop.NetworkManager.Device";
const WIFI_P2P: &str = "org.freedesktop.NetworkManager.Device.WifiP2P";
const PEER: &str = "org.freedesktop.NetworkManager.WifiP2PPeer";

/// `NM_DEVICE_TYPE_WIFI_P2P`.
const WIFI_P2P_TYPE: u32 = 30;
/// `NM_ACTIVE_CONNECTION_STATE_ACTIVATED` and `…_DEACTIVATED`.
const ACTIVATED: u32 = 2;
const DEACTIVATED: u32 = 4;

/// How long a search lasts; [`P2p::find`] starts the next as it ends.
const FIND_FOR: i32 = 120;

/// How long the TV may take to accept: its owner may need to press OK.
const ACCEPT_WITHIN: Duration = Duration::from_secs(60);

#[derive(Debug, thiserror::Error)]
pub enum P2pError {
    #[error(transparent)]
    Bus(#[from] zbus::Error),
    #[error(
        "this computer's Wi-Fi can't cast to TVs directly: it needs Wi-Fi Direct, which NetworkManager runs only with wpa_supplicant"
    )]
    NoDevice,
    #[error("the system bus hung up")]
    BusGone,
    #[error("the TV didn't accept the connection")]
    NotAccepted,
    #[error("the connection to the TV got no address")]
    NoAddress,
}

impl P2pError {
    /// Whether Wi-Fi Direct is missing from this computer altogether: no
    /// NetworkManager on the system bus, or no Wi-Fi Direct device in it.
    pub fn is_unavailable(&self) -> bool {
        match self {
            P2pError::NoDevice => true,
            P2pError::Bus(zbus::Error::MethodError(name, _, _)) => {
                name.as_str() == "org.freedesktop.DBus.Error.ServiceUnknown"
            }
            P2pError::Bus(zbus::Error::FDO(error)) => {
                matches!(**error, zbus::fdo::Error::ServiceUnknown(_))
            }
            _ => false,
        }
    }
}

impl From<zbus::fdo::Error> for P2pError {
    fn from(error: zbus::fdo::Error) -> Self {
        P2pError::Bus(error.into())
    }
}

/// A display NetworkManager saw.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Peer {
    pub path: String,
    pub name: String,
}

/// This computer's address on a link, and the length of its network's prefix.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Address {
    pub ip: Ipv4Addr,
    pub prefix: u32,
}

impl Address {
    /// Whether `peer` is on the link's network.
    pub fn reaches(self, peer: IpAddr) -> bool {
        let host_bits = 32u32.saturating_sub(self.prefix);
        let network = |ip: Ipv4Addr| u32::from(ip).checked_shr(host_bits);
        matches!(peer, IpAddr::V4(peer) if network(peer) == network(self.ip))
    }
}

/// The computer's Wi-Fi Direct device.
pub struct P2p {
    connection: Connection,
    device: OwnedObjectPath,
}

impl P2p {
    /// The first Wi-Fi Direct device.
    pub fn open(connection: &Connection) -> Result<Self, P2pError> {
        let manager = zbus::block_on(Proxy::new(connection, NM, NM_PATH, NM))?;
        let devices: Vec<OwnedObjectPath> = zbus::block_on(manager.call("GetDevices", &()))?;
        let device = devices
            .into_iter()
            .find(|device| {
                zbus::block_on(Proxy::new(connection, NM, device.as_str(), DEVICE))
                    .and_then(|proxy| zbus::block_on(proxy.get_property::<u32>("DeviceType")))
                    .is_ok_and(|kind| kind == WIFI_P2P_TYPE)
            })
            .ok_or(P2pError::NoDevice)?;
        Ok(Self {
            connection: connection.clone(),
            device,
        })
    }

    fn proxy(&self) -> Result<Proxy<'_>, P2pError> {
        Ok(zbus::block_on(Proxy::new(
            &self.connection,
            NM,
            self.device.as_str(),
            WIFI_P2P,
        ))?)
    }

    /// The displays seen now.
    pub fn peers(&self) -> Result<Vec<Peer>, P2pError> {
        let paths: Vec<OwnedObjectPath> = zbus::block_on(self.proxy()?.get_property("Peers"))?;
        Ok(paths
            .into_iter()
            .filter_map(|path| {
                let peer =
                    zbus::block_on(Proxy::new(&self.connection, NM, path.as_str(), PEER)).ok()?;
                let ies: Vec<u8> = zbus::block_on(peer.get_property("WfdIEs")).ok()?;
                let name: String = zbus::block_on(peer.get_property("Name")).ok()?;
                wfd::is_sink(&ies).then(|| Peer {
                    path: path.to_string(),
                    name,
                })
            })
            .collect())
    }

    /// Searches until a search fails, calling `changed` with the displays
    /// each time `woken` hears that a peer came or went.
    fn find(
        &self,
        woken: &Receiver<()>,
        changed: impl Fn(Vec<Peer>),
    ) -> Result<Infallible, P2pError> {
        let proxy = self.proxy()?;
        let search = || {
            let options = HashMap::from([("timeout", Variant::from(FIND_FOR))]);
            zbus::block_on(proxy.call_method("StartFind", &(options,))).map(drop)
        };
        search()?;
        changed(self.peers()?);
        let mut last_search = Instant::now();
        loop {
            let wait = Duration::from_secs(FIND_FOR as u64).saturating_sub(last_search.elapsed());
            match woken.recv_timeout(wait) {
                Ok(()) => changed(self.peers()?),
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => return Err(P2pError::BusGone),
            }
            if last_search.elapsed() >= Duration::from_secs(FIND_FOR as u64) {
                search()?;
                last_search = Instant::now();
            }
        }
    }

    /// Connects to the display at `peer`, as a source: the link, and this
    /// computer's address on it, where the TV will reach it. The link goes
    /// when the [`Link`] drops, or this process ends.
    pub fn connect(&self, peer: &str) -> Result<(Link, Address), P2pError> {
        let hardware: String = zbus::block_on(
            zbus::block_on(Proxy::new(&self.connection, NM, peer, PEER))?.get_property("HwAddress"),
        )?;
        let settings = HashMap::from([
            (
                "connection",
                HashMap::from([
                    ("type", Variant::from("wifi-p2p")),
                    ("id", Variant::from("Domicile cast")),
                    ("autoconnect", Variant::from(false)),
                ]),
            ),
            (
                "wifi-p2p",
                HashMap::from([
                    ("peer", Variant::from(hardware)),
                    ("wfd-ies", Variant::from(wfd::source_ies())),
                ]),
            ),
        ]);
        let options = HashMap::from([
            ("persist", Variant::from("volatile")),
            ("bind-activation", Variant::from("dbus-client")),
        ]);
        let manager = zbus::block_on(Proxy::new(&self.connection, NM, NM_PATH, NM))?;
        let peer_path = OwnedObjectPath::try_from(peer.to_string())?;
        let (_, active, _): (
            OwnedObjectPath,
            OwnedObjectPath,
            HashMap<String, OwnedVariant>,
        ) = zbus::block_on(manager.call(
            "AddAndActivateConnection2",
            &(settings, &self.device, &peer_path, options),
        ))?;
        let link = Link {
            connection: self.connection.clone(),
            active,
        };
        link.activated()?;
        let address = link.address()?;
        Ok((link, address))
    }
}

/// Finds displays until the process ends, calling `changed` with the ones
/// seen each time one comes or goes. A search that fails, as it does while
/// Wi-Fi is off, starts again `retry_after` later on the device there is then;
/// `failed` hears why, once for as long as it keeps failing the same way. Returns
/// only when it can't listen on the bus.
pub fn keep_finding(
    connection: &Connection,
    retry_after: Duration,
    changed: impl Fn(Vec<Peer>),
    failed: impl Fn(&P2pError),
) -> Result<Infallible, P2pError> {
    let woken = peers_moving(connection)?;
    let listed = Cell::new(false);
    let mut last = None;
    loop {
        let Err(why) = P2p::open(connection).and_then(|p2p| {
            p2p.find(&woken, |peers| {
                listed.set(true);
                changed(peers);
            })
        });
        let worked = listed.replace(false);
        if worked {
            changed(Vec::new());
        }
        let said = why.to_string();
        if worked || last.as_ref() != Some(&said) {
            failed(&why);
            last = Some(said);
        }
        std::thread::sleep(retry_after);
    }
}

/// Hears each peer that comes to or goes from any Wi-Fi Direct device, so it
/// outlasts the device a search runs on.
fn peers_moving(connection: &Connection) -> Result<Receiver<()>, P2pError> {
    let rule = MatchRule::builder()
        .msg_type(zbus::message::Type::Signal)
        .interface(WIFI_P2P)
        .build()?;
    let mut signals = zbus::block_on(MessageStream::for_match_rule(rule, connection, None))?;
    let (wake, woken) = channel();
    std::thread::spawn(move || {
        while zbus::block_on(signals.next()).is_some_and(|signal| signal.is_ok()) {
            if wake.send(()).is_err() {
                break;
            }
        }
    });
    Ok(woken)
}

/// A connection to a TV, deactivated when dropped.
pub struct Link {
    connection: Connection,
    active: OwnedObjectPath,
}

impl Link {
    fn active(&self) -> Result<Proxy<'_>, P2pError> {
        Ok(zbus::block_on(Proxy::new(
            &self.connection,
            NM,
            self.active.as_str(),
            "org.freedesktop.NetworkManager.Connection.Active",
        ))?)
    }

    /// Waits for the TV to accept.
    fn activated(&self) -> Result<(), P2pError> {
        let deadline = Instant::now() + ACCEPT_WITHIN;
        let active = self.active()?;
        while Instant::now() < deadline {
            match zbus::block_on(active.get_property::<u32>("State"))? {
                ACTIVATED => return Ok(()),
                DEACTIVATED => return Err(P2pError::NotAccepted),
                _ => std::thread::sleep(Duration::from_millis(250)),
            }
        }
        Err(P2pError::NotAccepted)
    }

    /// This computer's IPv4 address on the link.
    fn address(&self) -> Result<Address, P2pError> {
        let config: OwnedObjectPath = zbus::block_on(self.active()?.get_property("Ip4Config"))?;
        let ip4 = zbus::block_on(Proxy::new(
            &self.connection,
            NM,
            config.as_str(),
            "org.freedesktop.NetworkManager.IP4Config",
        ))?;
        let data: Vec<HashMap<String, OwnedVariant>> =
            zbus::block_on(ip4.get_property("AddressData"))?;
        data.iter()
            .find_map(|entry| {
                let ip = String::try_from(entry.get("address")?.clone()).ok()?;
                let prefix = u32::try_from(entry.get("prefix")?.clone()).ok()?;
                Some(Address {
                    ip: ip.parse().ok()?,
                    prefix,
                })
            })
            .ok_or(P2pError::NoAddress)
    }
}

impl Drop for Link {
    fn drop(&mut self) {
        let _ = zbus::block_on(Proxy::new(&self.connection, NM, NM_PATH, NM)).and_then(|manager| {
            zbus::block_on(manager.call_method("DeactivateConnection", &(&self.active,))).map(drop)
        });
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;
    use std::os::unix::net::UnixStream;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::mpsc::channel;
    use std::sync::Arc;
    use std::time::Duration;

    use zbus::{connection::Builder, OwnedObjectPath, OwnedVariant};

    use super::{keep_finding, P2pError, Peer, NM_PATH, WIFI_P2P, WIFI_P2P_TYPE};

    const DEVICE_PATH: &str = "/org/freedesktop/NetworkManager/Devices/1";
    const PEER_PATH: &str = "/org/freedesktop/NetworkManager/WifiP2PPeer/1";

    fn path(path: &str) -> OwnedObjectPath {
        OwnedObjectPath::try_from(path.to_string()).expect("a path")
    }

    struct Manager;

    #[zbus::interface(name = "org.freedesktop.NetworkManager")]
    impl Manager {
        fn get_devices(&self) -> Vec<OwnedObjectPath> {
            vec![path(DEVICE_PATH)]
        }
    }

    struct Device;

    #[zbus::interface(name = "org.freedesktop.NetworkManager.Device")]
    impl Device {
        #[zbus(property)]
        fn device_type(&self) -> u32 {
            WIFI_P2P_TYPE
        }
    }

    /// A Wi-Fi Direct device that sees one TV, and answers as NetworkManager
    /// does while Wi-Fi is `off`.
    struct WifiP2p {
        off: Arc<AtomicBool>,
    }

    impl WifiP2p {
        fn on(&self) -> zbus::fdo::Result<()> {
            match self.off.load(Ordering::SeqCst) {
                true => Err(zbus::fdo::Error::Failed("Wi-Fi is off".into())),
                false => Ok(()),
            }
        }
    }

    #[zbus::interface(name = "org.freedesktop.NetworkManager.Device.WifiP2P")]
    impl WifiP2p {
        fn start_find(&self, _options: HashMap<String, OwnedVariant>) -> zbus::fdo::Result<()> {
            self.on()
        }

        #[zbus(property)]
        fn peers(&self) -> zbus::fdo::Result<Vec<OwnedObjectPath>> {
            self.on().map(|()| vec![path(PEER_PATH)])
        }
    }

    struct Tv;

    #[zbus::interface(name = "org.freedesktop.NetworkManager.WifiP2PPeer")]
    impl Tv {
        #[zbus(property)]
        fn name(&self) -> String {
            "Fire TV".into()
        }

        #[zbus(property, name = "WfdIEs")]
        fn wfd_ies(&self) -> Vec<u8> {
            vec![0x00, 0x00, 0x06, 0x01, 0x11, 0x1c, 0x44, 0x00, 0x32]
        }
    }

    #[test]
    fn tvs_go_while_the_search_fails_and_come_back_once_it_works() {
        const SOON: Duration = Duration::from_secs(20);
        let off = Arc::new(AtomicBool::new(true));
        let device = WifiP2p { off: off.clone() };
        let (ours, theirs) = UnixStream::pair().expect("a connection");
        let network_manager = std::thread::spawn(move || {
            zbus::block_on(
                Builder::unix_stream(theirs)
                    .server(zbus::Guid::generate())
                    .p2p()
                    .serve_at(NM_PATH, Manager)
                    .serve_at(DEVICE_PATH, Device)
                    .serve_at(DEVICE_PATH, device)
                    .serve_at(PEER_PATH, Tv)
                    .build(),
            )
            .expect("NetworkManager serves")
        });
        let connection =
            zbus::block_on(Builder::unix_stream(ours).p2p().build()).expect("the finder connects");
        let network_manager = network_manager.join().expect("NetworkManager serves");
        let (found, peers) = channel();
        let (failing, failures) = channel();
        std::thread::spawn(move || {
            keep_finding(
                &connection,
                Duration::ZERO,
                |peers| found.send(peers).expect("the test listens"),
                |why| failing.send(why.to_string()).expect("the test listens"),
            )
        });
        let tv = vec![Peer {
            path: PEER_PATH.into(),
            name: "Fire TV".into(),
        }];

        let why = failures.recv_timeout(SOON).expect("it says why");
        assert!(why.contains("Wi-Fi is off"), "{why}");
        off.store(false, Ordering::SeqCst);
        assert_eq!(peers.recv_timeout(SOON), Ok(tv.clone()));

        off.store(true, Ordering::SeqCst);
        zbus::block_on(network_manager.emit_signal(
            None::<()>,
            DEVICE_PATH,
            WIFI_P2P,
            "PeerRemoved",
            &(path(PEER_PATH),),
        ))
        .expect("the TV goes");
        assert_eq!(peers.recv_timeout(SOON), Ok(vec![]));
        off.store(false, Ordering::SeqCst);
        assert_eq!(peers.recv_timeout(SOON), Ok(tv));
    }

    #[test]
    fn wifi_direct_missing_from_the_computer_is_unavailable() {
        assert!(P2pError::NoDevice.is_unavailable());
        let no_network_manager = zbus::Error::FDO(Box::new(zbus::fdo::Error::ServiceUnknown(
            "The name is not activatable".to_string(),
        )));
        assert!(P2pError::Bus(no_network_manager).is_unavailable());
    }

    #[test]
    fn a_tv_that_fails_is_not_unavailable() {
        assert!(!P2pError::NotAccepted.is_unavailable());
        assert!(!P2pError::NoAddress.is_unavailable());
        assert!(!P2pError::Bus(zbus::Error::Failure("boom".to_string())).is_unavailable());
    }
}
