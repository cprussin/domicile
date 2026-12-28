//! The parts of the desktop's system a shell reaches through exact calls, and
//! which calls each part is.
//!
//! [`PARTS`] lists each call that `@domicile-desktop/system-battery`,
//! `system-backlight`, `system-audio`, `system-bluetooth`, `system-network`,
//! `system-media`, the SDK's Miracast, tray menus and icon theme,
//! `system-apps`' site icons, and Manganese's idle inhibitor and mail notices
//! make, field by field. A request no part lists is broad: it can reach
//! anything a file, a program or D-Bus can. `crate::permissions` turns either
//! into what a shell must be allowed.
//!
//! A locked desktop still runs the calls under `always`, so a lock screen can
//! show the battery and Bluetooth, adjust the brightness and volume, and show
//! and control what plays, and the brightness follows the room. Anything else
//! is refused while locked. See `docs/LOCK.md`.
//!
//! `platform/core/protocol/wire/lock-screen-readouts.jsonl` records the
//! calls the libraries send; their tests and this crate's check against it.

use std::path::{Component, Path};

use domicile_protocol::{Bus, Permission, SystemRequest};

use crate::exact_call::{fits, ExactCall, Word};

/// The calls that reach one part.
struct Listed {
    part: Permission,
    /// Those a locked desktop runs too.
    always: &'static [ExactCall],
    /// Those only an unlocked one runs.
    unlocked: &'static [ExactCall],
}

const UPOWER: &str = "org.freedesktop.UPower";
const DISPLAY_DEVICE: &str = "/org/freedesktop/UPower/devices/DisplayDevice";
const PROPERTIES: &str = "org.freedesktop.DBus.Properties";
const OBJECTS: &str = "org.freedesktop.DBus.ObjectManager";
const NM: &str = "org.freedesktop.NetworkManager";
const NM_PATH: &str = "/org/freedesktop/NetworkManager";
const NM_DEVICES: &str = "/org/freedesktop/NetworkManager/Devices";
const NM_ACCESS_POINTS: &str = "/org/freedesktop/NetworkManager/AccessPoint";
const NM_SETTINGS: &str = "/org/freedesktop/NetworkManager/Settings";
const NM_PROFILE: &str = "org.freedesktop.NetworkManager.Settings.Connection";
const IWD: &str = "net.connman.iwd";
const IWD_PATH: &str = "/net/connman/iwd";
const IWD_STATION: &str = "net.connman.iwd.Station";
const IWD_KNOWN: &str = "net.connman.iwd.KnownNetwork";
const WPA: &str = "fi.w1.wpa_supplicant1";
const WPA_PATH: &str = "/fi/w1/wpa_supplicant1";
const MIRACAST: &str = "com.domicile_desktop.Miracast";
const MIRACAST_PATH: &str = "/com/domicile_desktop/Miracast";
const MIRACAST_CALLS: &str = "com.domicile_desktop.Miracast1";
const PORTAL: &str = "org.freedesktop.portal.Desktop";
const PORTAL_PATH: &str = "/org/freedesktop/portal/desktop";
const PORTAL_REQUESTS: &str = "/org/freedesktop/portal/desktop/request";
/// The Inhibit portal's flag for the idle timer.
const IDLE: i64 = 8;
const ASSISTANT: &str = "com.domicile_desktop.Assistant";
const ASSISTANT_PATH: &str = "/com/domicile_desktop/Assistant";
const ASSISTANT_CALLS: &str = "com.domicile_desktop.Assistant1";
const NOTIFICATIONS: &str = "org.freedesktop.Notifications";
const NOTIFICATIONS_PATH: &str = "/org/freedesktop/Notifications";
/// The browser a site is told asks for its page. See
/// `platform/system/installed-apps/src/curl.ts`.
const BROWSER: &str = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";
const DBUSMENU: &str = "com.canonical.dbusmenu";
/// Domicile's own Settings portal backend.
const SETTINGS: &str = "org.freedesktop.impl.portal.desktop.domicile";
const SETTINGS_CALLS: &str = "org.freedesktop.impl.portal.Settings";
const BLUEZ: &str = "org.bluez";
const BLUEZ_PATH: &str = "/org/bluez";
const ADAPTER: &str = "org.bluez.Adapter1";
const DEVICE: &str = "org.bluez.Device1";
const SENSOR_PROXY: &str = "net.hadess.SensorProxy";
const SENSORS: &str = "/net/hadess/SensorProxy";
const BUS_DAEMON: &str = "org.freedesktop.DBus";
const BUS_PATH: &str = "/org/freedesktop/DBus";
const MPRIS: &str = "org.mpris.MediaPlayer2";
const MPRIS_PLAYER: &str = "org.mpris.MediaPlayer2.Player";
const MPRIS_PATH: &str = "/org/mpris/MediaPlayer2";
/// Every MPRIS player's bus name starts with this.
const PLAYERS: &str = "org.mpris.MediaPlayer2.";

/// `pactl`'s environment: `system-audio` reads its output in the C locale.
const C_LOCALE: &[(&str, &str)] = &[("LC_ALL", "C")];

/// The system bus's names that come and go, so a service that stops or starts
/// again is seen. Hears every program that joins or leaves, and nothing they
/// say.
const SERVICES_COME_AND_GO: ExactCall = names_come_and_go(Bus::System);

/// The session bus's, so a media player or the Miracast service is.
const APPLICATIONS_COME_AND_GO: ExactCall = names_come_and_go(Bus::Session);

const fn names_come_and_go(bus: Bus) -> ExactCall {
    ExactCall::Match {
        bus,
        sender: Some(Word::Is(BUS_DAEMON)),
        path: Some(Word::Is(BUS_PATH)),
        interface: Some(BUS_DAEMON),
        member: Some("NameOwnerChanged"),
    }
}

/// Every part, and each call that reaches it. A system bus call names its
/// service, and a spawn runs from `PATH`, so a page names no service or
/// program of its own. On the session bus, a call reaches only the bus itself,
/// an MPRIS player, Domicile's Miracast service and Settings portal, the
/// notification server, the Inhibit portal, or an application's menu.
const PARTS: &[Listed] = &[
    Listed {
        part: Permission::Battery,
        always: &[
            SERVICES_COME_AND_GO,
            // The battery's charge. Reads UPower's combined device; changes
            // nothing.
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(UPOWER),
                path: Word::Is(DISPLAY_DEVICE),
                interface: PROPERTIES,
                member: "GetAll",
                signature: "s",
                body: &[Word::Is("org.freedesktop.UPower.Device")],
            },
            // Changes to the battery's charge. Hears one service's one signal.
            ExactCall::Match {
                bus: Bus::System,
                sender: Some(Word::Is(UPOWER)),
                path: Some(Word::Is(DISPLAY_DEVICE)),
                interface: Some(PROPERTIES),
                member: Some("PropertiesChanged"),
            },
        ],
        unlocked: &[],
    },
    Listed {
        part: Permission::Brightness,
        always: &[
            SERVICES_COME_AND_GO,
            // Sets a backlight, as the keyboard's brightness keys may. logind allows
            // only the session's own seat, and only a device that exists.
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is("org.freedesktop.login1"),
                path: Word::Is("/org/freedesktop/login1/session/auto"),
                interface: "org.freedesktop.login1.Session",
                member: "SetBrightness",
                signature: "ssu",
                body: &[Word::Is("backlight"), Word::Name, Word::Whole],
            },
            // The ambient light sensor, for automatic brightness: iio-sensor-proxy's
            // properties, a claim that keeps it reading, its release, and changes to
            // them.
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(SENSOR_PROXY),
                path: Word::Is(SENSORS),
                interface: PROPERTIES,
                member: "GetAll",
                signature: "s",
                body: &[Word::Is(SENSOR_PROXY)],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(SENSOR_PROXY),
                path: Word::Is(SENSORS),
                interface: SENSOR_PROXY,
                member: "ClaimLight",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(SENSOR_PROXY),
                path: Word::Is(SENSORS),
                interface: SENSOR_PROXY,
                member: "ReleaseLight",
                signature: "",
                body: &[],
            },
            ExactCall::Match {
                bus: Bus::System,
                sender: Some(Word::Is(SENSOR_PROXY)),
                path: Some(Word::Is(SENSORS)),
                interface: Some(PROPERTIES),
                member: Some("PropertiesChanged"),
            },
        ],
        unlocked: &[],
    },
    Listed {
        part: Permission::Sound,
        always: &[
            // The sound server's state, and its changes. Reads only.
            ExactCall::Spawn {
                argv: &[
                    Word::Is("pactl"),
                    Word::Is("-f"),
                    Word::Is("json"),
                    Word::OneOf(&["info", "list", "subscribe"]),
                ],
                env: C_LOCALE,
            },
            // An output's volume or mute, as the keyboard's volume keys may. `--` stops
            // the device name being read as an option. Inputs are left out: unmuting
            // a microphone would let a locked desktop record.
            ExactCall::Spawn {
                argv: &[
                    Word::Is("pactl"),
                    Word::Is("--"),
                    Word::Is("set-sink-volume"),
                    Word::Name,
                    Word::Whole,
                ],
                env: C_LOCALE,
            },
            ExactCall::Spawn {
                argv: &[
                    Word::Is("pactl"),
                    Word::Is("--"),
                    Word::Is("set-sink-mute"),
                    Word::Name,
                    Word::OneOf(&["0", "1"]),
                ],
                env: C_LOCALE,
            },
        ],
        unlocked: &[
            // The names `pactl` can't write as JSON. Reads only.
            ExactCall::Spawn {
                argv: &[Word::Is("pactl"), Word::Is("list")],
                env: C_LOCALE,
            },
            // A microphone's volume, and what applications play and record.
            ExactCall::Spawn {
                argv: &[
                    Word::Is("pactl"),
                    Word::Is("--"),
                    Word::OneOf(&[
                        "set-source-volume",
                        "set-sink-input-volume",
                        "set-source-output-volume",
                    ]),
                    Word::Name,
                    Word::Whole,
                ],
                env: C_LOCALE,
            },
            ExactCall::Spawn {
                argv: &[
                    Word::Is("pactl"),
                    Word::Is("--"),
                    Word::OneOf(&[
                        "set-source-mute",
                        "set-sink-input-mute",
                        "set-source-output-mute",
                    ]),
                    Word::Name,
                    Word::OneOf(&["0", "1"]),
                ],
                env: C_LOCALE,
            },
            // The device new sounds go to, and moving one that already plays.
            ExactCall::Spawn {
                argv: &[
                    Word::Is("pactl"),
                    Word::Is("--"),
                    Word::OneOf(&["set-default-sink", "set-default-source"]),
                    Word::Name,
                ],
                env: C_LOCALE,
            },
            ExactCall::Spawn {
                argv: &[
                    Word::Is("pactl"),
                    Word::Is("--"),
                    Word::OneOf(&["move-sink-input", "move-source-output"]),
                    Word::Name,
                    Word::Name,
                ],
                env: C_LOCALE,
            },
            // A device's port, such as its headphones, and its card's profile.
            ExactCall::Spawn {
                argv: &[
                    Word::Is("pactl"),
                    Word::Is("--"),
                    Word::OneOf(&["set-sink-port", "set-source-port"]),
                    Word::Name,
                    Word::Name,
                ],
                env: C_LOCALE,
            },
            ExactCall::Spawn {
                argv: &[
                    Word::Is("pactl"),
                    Word::Is("--"),
                    Word::Is("set-card-profile"),
                    Word::Name,
                    Word::Name,
                ],
                env: C_LOCALE,
            },
        ],
    },
    Listed {
        part: Permission::Bluetooth,
        always: &[
            SERVICES_COME_AND_GO,
            // Bluetooth adapters, connected devices and their batteries. Reads BlueZ's
            // objects.
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(BLUEZ),
                path: Word::Is("/"),
                interface: OBJECTS,
                member: "GetManagedObjects",
                signature: "",
                body: &[],
            },
            // Changes to them. Hears BlueZ's signals only.
            ExactCall::Match {
                bus: Bus::System,
                sender: Some(Word::Is(BLUEZ)),
                path: None,
                interface: None,
                member: None,
            },
        ],
        unlocked: &[
            // Turns an adapter on or off, and scans with it.
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(BLUEZ),
                path: Word::Within(BLUEZ_PATH),
                interface: PROPERTIES,
                member: "Set",
                signature: "ssv",
                body: &[Word::Is(ADAPTER), Word::Is("Powered"), Word::Switch(None)],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(BLUEZ),
                path: Word::Within(BLUEZ_PATH),
                interface: ADAPTER,
                member: "StartDiscovery",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(BLUEZ),
                path: Word::Within(BLUEZ_PATH),
                interface: ADAPTER,
                member: "StopDiscovery",
                signature: "",
                body: &[],
            },
            // Connects a device, and pairs with one, trusts it to reconnect and
            // forgets it.
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(BLUEZ),
                path: Word::Within(BLUEZ_PATH),
                interface: DEVICE,
                member: "Connect",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(BLUEZ),
                path: Word::Within(BLUEZ_PATH),
                interface: DEVICE,
                member: "Disconnect",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(BLUEZ),
                path: Word::Within(BLUEZ_PATH),
                interface: DEVICE,
                member: "Pair",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(BLUEZ),
                path: Word::Within(BLUEZ_PATH),
                interface: PROPERTIES,
                member: "Set",
                signature: "ssv",
                body: &[
                    Word::Is(DEVICE),
                    Word::Is("Trusted"),
                    Word::Switch(Some(true)),
                ],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(BLUEZ),
                path: Word::Within(BLUEZ_PATH),
                interface: ADAPTER,
                member: "RemoveDevice",
                signature: "o",
                body: &[Word::Within(BLUEZ_PATH)],
            },
        ],
    },
    Listed {
        part: Permission::Network,
        always: &[SERVICES_COME_AND_GO],
        unlocked: &[
            // Which network service runs.
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(BUS_DAEMON),
                path: Word::Is(BUS_PATH),
                interface: BUS_DAEMON,
                member: "NameHasOwner",
                signature: "s",
                body: &[Word::OneOf(&[NM, IWD, WPA])],
            },
            // NetworkManager's objects, and changes to them. A profile is read
            // without its passwords.
            ExactCall::Match {
                bus: Bus::System,
                sender: Some(Word::Is(NM)),
                path: None,
                interface: None,
                member: None,
            },
            ExactCall::Match {
                bus: Bus::System,
                sender: Some(Word::Is(NM)),
                path: None,
                interface: Some(PROPERTIES),
                member: Some("PropertiesChanged"),
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(NM),
                path: Word::Is(NM_PATH),
                interface: PROPERTIES,
                member: "GetAll",
                signature: "s",
                body: &[Word::Is(NM)],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(NM),
                path: Word::Within(NM_PATH),
                interface: PROPERTIES,
                member: "GetAll",
                signature: "s",
                body: &[Word::OneOf(&[
                    "org.freedesktop.NetworkManager.AccessPoint",
                    "org.freedesktop.NetworkManager.Connection.Active",
                    "org.freedesktop.NetworkManager.Device",
                    "org.freedesktop.NetworkManager.Device.Wireless",
                    "org.freedesktop.NetworkManager.IP4Config",
                ])],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(NM),
                path: Word::Is(NM_PATH),
                interface: NM,
                member: "GetDevices",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(NM),
                path: Word::Is(NM_SETTINGS),
                interface: "org.freedesktop.NetworkManager.Settings",
                member: "ListConnections",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(NM),
                path: Word::Within(NM_SETTINGS),
                interface: NM_PROFILE,
                member: "GetSettings",
                signature: "",
                body: &[],
            },
            // The Wi-Fi radio, a scan, and joining, leaving and forgetting a
            // network. A new profile holds a password and nothing else: one can also
            // name DNS servers, and files to read as root.
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(NM),
                path: Word::Is(NM_PATH),
                interface: PROPERTIES,
                member: "Set",
                signature: "ssv",
                body: &[
                    Word::Is(NM),
                    Word::Is("WirelessEnabled"),
                    Word::Switch(None),
                ],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(NM),
                path: Word::Within(NM_DEVICES),
                interface: "org.freedesktop.NetworkManager.Device.Wireless",
                member: "RequestScan",
                signature: "a{sv}",
                body: &[Word::Nothing],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(NM),
                path: Word::Is(NM_PATH),
                interface: NM,
                member: "AddAndActivateConnection",
                signature: "a{sa{sv}}oo",
                body: &[
                    Word::WifiPassword,
                    Word::Within(NM_DEVICES),
                    Word::Within(NM_ACCESS_POINTS),
                ],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(NM),
                path: Word::Is(NM_PATH),
                interface: NM,
                member: "ActivateConnection",
                signature: "ooo",
                body: &[
                    Word::Within(NM_SETTINGS),
                    Word::Within(NM_DEVICES),
                    Word::Within(NM_ACCESS_POINTS),
                ],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(NM),
                path: Word::Within(NM_DEVICES),
                interface: "org.freedesktop.NetworkManager.Device",
                member: "Disconnect",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(NM),
                path: Word::Within(NM_SETTINGS),
                interface: NM_PROFILE,
                member: "Delete",
                signature: "",
                body: &[],
            },
            // iwd's, the same.
            ExactCall::Match {
                bus: Bus::System,
                sender: Some(Word::Is(IWD)),
                path: None,
                interface: None,
                member: None,
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(IWD),
                path: Word::Is("/"),
                interface: OBJECTS,
                member: "GetManagedObjects",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(IWD),
                path: Word::Within(IWD_PATH),
                interface: IWD_STATION,
                member: "GetOrderedNetworks",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(IWD),
                path: Word::Within(IWD_PATH),
                interface: "net.connman.iwd.StationDiagnostic",
                member: "GetDiagnostics",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(IWD),
                path: Word::Within(IWD_PATH),
                interface: PROPERTIES,
                member: "Set",
                signature: "ssv",
                body: &[
                    Word::Is("net.connman.iwd.Device"),
                    Word::Is("Powered"),
                    Word::Switch(None),
                ],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(IWD),
                path: Word::Within(IWD_PATH),
                interface: IWD_STATION,
                member: "Scan",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(IWD),
                path: Word::Within(IWD_PATH),
                interface: "net.connman.iwd.Network",
                member: "Connect",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(IWD),
                path: Word::Within(IWD_PATH),
                interface: IWD_STATION,
                member: "Disconnect",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(IWD),
                path: Word::Within(IWD_PATH),
                interface: IWD_KNOWN,
                member: "Forget",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(IWD),
                path: Word::Within(IWD_PATH),
                interface: PROPERTIES,
                member: "Set",
                signature: "ssv",
                body: &[
                    Word::Is(IWD_KNOWN),
                    Word::Is("AutoConnect"),
                    Word::Switch(None),
                ],
            },
            // Joins a new network with its password, which iwd asks an agent for.
            ExactCall::Spawn {
                argv: &[
                    Word::Is("iwctl"),
                    Word::Is("--passphrase"),
                    Word::Name,
                    Word::Is("station"),
                    Word::Name,
                    Word::Is("connect"),
                    Word::Name,
                ],
                env: &[],
            },
            // wpa_supplicant's network. Reads only.
            ExactCall::Match {
                bus: Bus::System,
                sender: Some(Word::Is(WPA)),
                path: None,
                interface: None,
                member: None,
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(WPA),
                path: Word::Is(WPA_PATH),
                interface: PROPERTIES,
                member: "GetAll",
                signature: "s",
                body: &[Word::Is(WPA)],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(WPA),
                path: Word::Within(WPA_PATH),
                interface: PROPERTIES,
                member: "GetAll",
                signature: "s",
                body: &[Word::OneOf(&[
                    "fi.w1.wpa_supplicant1.BSS",
                    "fi.w1.wpa_supplicant1.Interface",
                ])],
            },
            // Each interface's addresses and gateway.
            ExactCall::Spawn {
                argv: &[
                    Word::Is("ip"),
                    Word::Is("-j"),
                    Word::Is("address"),
                    Word::Is("show"),
                ],
                env: &[],
            },
            ExactCall::Spawn {
                argv: &[
                    Word::Is("ip"),
                    Word::Is("-j"),
                    Word::Is("route"),
                    Word::Is("show"),
                    Word::Is("default"),
                ],
                env: &[],
            },
            // Whether the network asks for a sign-in, and where. Its one address is
            // Chrome's, and answers nothing.
            ExactCall::Spawn {
                argv: &[
                    Word::Is("curl"),
                    Word::Is("--silent"),
                    Word::Is("--output"),
                    Word::Is("/dev/null"),
                    Word::Is("--max-time"),
                    Word::Is("15"),
                    Word::Is("--retry"),
                    Word::Is("3"),
                    Word::Is("--retry-all-errors"),
                    Word::Is("--write-out"),
                    Word::Is("%{http_code} %{redirect_url}"),
                    Word::Is("http://www.gstatic.com/generate_204"),
                ],
                env: &[],
            },
        ],
    },
    Listed {
        part: Permission::Casting,
        always: &[APPLICATIONS_COME_AND_GO],
        unlocked: &[
            // The TVs `domicile-miracast` finds, and a cast to one. What it sends is
            // picked in the screen share dialog.
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(MIRACAST),
                path: Word::Is(MIRACAST_PATH),
                interface: MIRACAST_CALLS,
                member: "Sinks",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(MIRACAST),
                path: Word::Is(MIRACAST_PATH),
                interface: MIRACAST_CALLS,
                member: "Cast",
                signature: "s",
                body: &[Word::Name],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(MIRACAST),
                path: Word::Is(MIRACAST_PATH),
                interface: MIRACAST_CALLS,
                member: "Stop",
                signature: "s",
                body: &[Word::Name],
            },
            // Those running, for a page that started none of them.
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(MIRACAST),
                path: Word::Is(MIRACAST_PATH),
                interface: MIRACAST_CALLS,
                member: "Casts",
                signature: "",
                body: &[],
            },
            ExactCall::Match {
                bus: Bus::Session,
                sender: None,
                path: Some(Word::Is(MIRACAST_PATH)),
                interface: Some(MIRACAST_CALLS),
                member: Some("SinksChanged"),
            },
            ExactCall::Match {
                bus: Bus::Session,
                sender: None,
                path: Some(Word::Is(MIRACAST_PATH)),
                interface: Some(MIRACAST_CALLS),
                member: Some("Started"),
            },
            ExactCall::Match {
                bus: Bus::Session,
                sender: None,
                path: Some(Word::Is(MIRACAST_PATH)),
                interface: Some(MIRACAST_CALLS),
                member: Some("Ended"),
            },
        ],
    },
    Listed {
        part: Permission::KeepAwake,
        always: &[],
        unlocked: &[
            // Holds off the idle timer, and nothing else the portal can: not signing
            // out, switching users or suspending.
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(PORTAL),
                path: Word::Is(PORTAL_PATH),
                interface: "org.freedesktop.portal.Inhibit",
                member: "Inhibit",
                signature: "sua{sv}",
                body: &[Word::Is(""), Word::Number(IDLE), Word::Reason],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(PORTAL),
                path: Word::Within(PORTAL_REQUESTS),
                interface: "org.freedesktop.portal.Request",
                member: "Close",
                signature: "",
                body: &[],
            },
        ],
    },
    Listed {
        part: Permission::Notify,
        always: &[],
        unlocked: &[
            // A new notification with no buttons, which stays up as long as the
            // server chooses. It replaces none, names no file to draw and claims no
            // application's desktop entry.
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(NOTIFICATIONS),
                path: Word::Is(NOTIFICATIONS_PATH),
                interface: NOTIFICATIONS,
                member: "Notify",
                signature: "susssasa{sv}i",
                body: &[
                    Word::Text,
                    Word::Number(0),
                    Word::Icon,
                    Word::Text,
                    Word::Text,
                    Word::Press,
                    Word::Picture,
                    Word::Number(-1),
                ],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(NOTIFICATIONS),
                path: Word::Is(NOTIFICATIONS_PATH),
                interface: NOTIFICATIONS,
                member: "CloseNotification",
                signature: "u",
                body: &[Word::Whole],
            },
            ExactCall::Match {
                bus: Bus::Session,
                sender: None,
                path: Some(Word::Is(NOTIFICATIONS_PATH)),
                interface: Some(NOTIFICATIONS),
                member: Some("ActionInvoked"),
            },
        ],
    },
    Listed {
        part: Permission::Assistant,
        always: &[
            // Ends its work and its call, as locking the desktop does.
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(ASSISTANT),
                path: Word::Is(ASSISTANT_PATH),
                interface: ASSISTANT_CALLS,
                member: "Stop",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(ASSISTANT),
                path: Word::Is(ASSISTANT_PATH),
                interface: ASSISTANT_CALLS,
                member: "HangUp",
                signature: "",
                body: &[],
            },
        ],
        unlocked: &[
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(ASSISTANT),
                path: Word::Is(ASSISTANT_PATH),
                interface: ASSISTANT_CALLS,
                member: "State",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(ASSISTANT),
                path: Word::Is(ASSISTANT_PATH),
                interface: ASSISTANT_CALLS,
                member: "Ask",
                signature: "s",
                body: &[Word::Text],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(ASSISTANT),
                path: Word::Is(ASSISTANT_PATH),
                interface: ASSISTANT_CALLS,
                member: "Answer",
                signature: "ss",
                body: &[Word::Text, Word::OneOf(&["no", "yes", "yes-from-now-on"])],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(ASSISTANT),
                path: Word::Is(ASSISTANT_PATH),
                interface: ASSISTANT_CALLS,
                member: "Call",
                signature: "s",
                body: &[Word::Text],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(ASSISTANT),
                path: Word::Is(ASSISTANT_PATH),
                interface: ASSISTANT_CALLS,
                member: "Clear",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(ASSISTANT),
                path: Word::Is(ASSISTANT_PATH),
                interface: ASSISTANT_CALLS,
                member: "SignIn",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(ASSISTANT),
                path: Word::Is(ASSISTANT_PATH),
                interface: ASSISTANT_CALLS,
                member: "CancelSignIn",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(ASSISTANT),
                path: Word::Is(ASSISTANT_PATH),
                interface: ASSISTANT_CALLS,
                member: "SignOut",
                signature: "",
                body: &[],
            },
            ExactCall::Match {
                bus: Bus::Session,
                sender: None,
                path: Some(Word::Is(ASSISTANT_PATH)),
                interface: Some(ASSISTANT_CALLS),
                member: Some("Changed"),
            },
            // Reads its answers aloud.
            ExactCall::Piped {
                argv: &[Word::Is("domicile-voice")],
            },
            // Downloads the voice.
            ExactCall::Piped {
                argv: &[Word::Is("domicile-speech-model"), Word::Is("voice")],
            },
        ],
    },
    Listed {
        part: Permission::Dictation,
        always: &[],
        unlocked: &[
            ExactCall::Piped {
                argv: &[Word::Is("domicile-speech")],
            },
            ExactCall::Piped {
                argv: &[Word::Is("domicile-speech"), Word::Is("--live")],
            },
            ExactCall::Piped {
                argv: &[
                    Word::Is("domicile-speech"),
                    Word::Is("--live"),
                    Word::Is("--until-pause"),
                ],
            },
            // Downloads the speech model.
            ExactCall::Piped {
                argv: &[Word::Is("domicile-speech-model")],
            },
        ],
    },
    Listed {
        part: Permission::ScreenKeyboard,
        always: &[],
        unlocked: &[
            // Types where no editor takes the text itself.
            ExactCall::Spawn {
                argv: &[Word::Is("domicile"), Word::Is("type"), Word::Said],
                env: &[],
            },
        ],
    },
    Listed {
        part: Permission::WebPages,
        always: &[],
        unlocked: &[
            // One address, and where it redirects, to standard output. `--` stops
            // it being read as an option, `--globoff` as a list of addresses.
            ExactCall::Spawn {
                argv: &[
                    Word::Is("curl"),
                    Word::Is("--silent"),
                    Word::Is("--fail"),
                    Word::Is("--location"),
                    Word::Is("--globoff"),
                    Word::Is("--proto"),
                    Word::Is("=http,https"),
                    Word::Is("--proto-redir"),
                    Word::Is("=http,https"),
                    Word::Is("--max-time"),
                    Word::Is("10"),
                    Word::Is("--user-agent"),
                    Word::Is(BROWSER),
                    Word::Is("--write-out"),
                    Word::Is("%{stderr}%{url_effective}\n%{content_type}"),
                    Word::Is("--"),
                    Word::WebAddress,
                ],
                env: &[],
            },
        ],
    },
    Listed {
        part: Permission::Menus,
        always: &[],
        unlocked: &[
            // An application's menu, wherever it answers: its layout, changes to
            // it, and telling it an entry was clicked or is about to show. Only
            // menus take these calls.
            ExactCall::Match {
                bus: Bus::Session,
                sender: Some(Word::Name),
                path: Some(Word::Name),
                interface: Some(DBUSMENU),
                member: None,
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Name,
                path: Word::Name,
                interface: DBUSMENU,
                member: "GetLayout",
                signature: "iias",
                body: &[Word::Integer, Word::Integer, Word::List(&[])],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Name,
                path: Word::Name,
                interface: DBUSMENU,
                member: "AboutToShow",
                signature: "i",
                body: &[Word::Integer],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Name,
                path: Word::Name,
                interface: DBUSMENU,
                member: "Event",
                signature: "isvu",
                body: &[
                    Word::Integer,
                    Word::Is("clicked"),
                    Word::Zero,
                    Word::Number(0),
                ],
            },
        ],
    },
    Listed {
        part: Permission::IconTheme,
        always: &[],
        unlocked: &[
            // How the config says applications look, and changes to it.
            ExactCall::Match {
                bus: Bus::Session,
                sender: Some(Word::Is(SETTINGS)),
                path: Some(Word::Is(PORTAL_PATH)),
                interface: Some(SETTINGS_CALLS),
                member: Some("SettingChanged"),
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(SETTINGS),
                path: Word::Is(PORTAL_PATH),
                interface: SETTINGS_CALLS,
                member: "ReadAll",
                signature: "as",
                body: &[Word::List(&["org.gnome.desktop.interface"])],
            },
        ],
    },
    Listed {
        part: Permission::Media,
        always: &[
            // The session bus's names, to find the media players among them.
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(BUS_DAEMON),
                path: Word::Is(BUS_PATH),
                interface: BUS_DAEMON,
                member: "ListNames",
                signature: "",
                body: &[],
            },
            APPLICATIONS_COME_AND_GO,
            // What a player plays: its name, track, status and position. Reads only.
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Under(PLAYERS),
                path: Word::Is(MPRIS_PATH),
                interface: PROPERTIES,
                member: "GetAll",
                signature: "s",
                body: &[Word::OneOf(&[MPRIS, MPRIS_PLAYER])],
            },
            // Play or pause, next and previous, as the keyboard's media keys may.
            // Seeking, opening a URI and quitting stay refused.
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Under(PLAYERS),
                path: Word::Is(MPRIS_PATH),
                interface: MPRIS_PLAYER,
                member: "PlayPause",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Under(PLAYERS),
                path: Word::Is(MPRIS_PATH),
                interface: MPRIS_PLAYER,
                member: "Next",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Under(PLAYERS),
                path: Word::Is(MPRIS_PATH),
                interface: MPRIS_PLAYER,
                member: "Previous",
                signature: "",
                body: &[],
            },
            // A player's changes and seeks. Any client may own a name under
            // `org.mpris.MediaPlayer2.`, so a sender would narrow nothing; the path
            // does.
            ExactCall::Match {
                bus: Bus::Session,
                sender: None,
                path: Some(Word::Is(MPRIS_PATH)),
                interface: None,
                member: None,
            },
        ],
        unlocked: &[],
    },
];

/// The permissions that list exactly `request`, none when it is broad. Any one
/// of them allows it.
pub fn parts_of(request: &SystemRequest) -> impl Iterator<Item = Permission> + '_ {
    PARTS
        .iter()
        .filter(move |listed| {
            listed
                .always
                .iter()
                .chain(listed.unlocked)
                .any(|call| fits(call, request))
        })
        .map(|listed| listed.part)
}

/// Whether `request` is a call a locked desktop runs.
pub(crate) fn runs_while_locked(request: &SystemRequest) -> bool {
    PARTS
        .iter()
        .flat_map(|listed| listed.always)
        .any(|call| fits(call, request))
}

/// Whether `path` is in `/sys`. One with `..` is not.
pub(crate) fn is_in_sys(path: &str) -> bool {
    let path = Path::new(path);
    path.starts_with("/sys")
        && path
            .components()
            .all(|part| !matches!(part, Component::ParentDir))
}
