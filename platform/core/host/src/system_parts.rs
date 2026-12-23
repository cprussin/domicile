//! The parts of the desktop's system a shell reaches through exact calls, and
//! which calls each part is.
//!
//! [`PARTS`] lists each call that `@domicile-desktop/system-battery`,
//! `system-backlight`, `system-audio`, `system-bluetooth` and `system-media`
//! make, field by field. A request no part lists is broad: it can reach
//! anything a file, a program or D-Bus can.
//!
//! A locked desktop still runs the calls under `always`, so a lock screen can
//! show the battery and Bluetooth, adjust the brightness and volume, and show
//! and control what plays, and the brightness follows the room. Anything else
//! is refused while locked. See `docs/LOCK.md`.
//!
//! `platform/core/protocol/wire/lock-screen-readouts.jsonl` records the
//! calls the libraries send; their tests and this crate's check against it.

use std::path::{Component, Path};

use domicile_protocol::{Bus, SystemRequest};

use crate::exact_call::{fits, ExactCall, Word};

/// A part of the desktop's system.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Part {
    /// The battery's charge.
    Battery,
    /// The screen's brightness, and the light in the room.
    Brightness,
    /// Volume, mute and the sound devices.
    Sound,
    /// Bluetooth adapters and devices.
    Bluetooth,
    /// What plays, and its controls.
    Media,
    /// The machine's hardware, as the kernel describes it: `/sys`, and changes
    /// to its devices. Reads only.
    Hardware,
}

/// The calls that reach one part.
struct Listed {
    part: Part,
    /// Those a locked desktop runs too.
    always: &'static [ExactCall],
    /// Those only an unlocked one runs.
    unlocked: &'static [ExactCall],
}

const UPOWER: &str = "org.freedesktop.UPower";
const DISPLAY_DEVICE: &str = "/org/freedesktop/UPower/devices/DisplayDevice";
const PROPERTIES: &str = "org.freedesktop.DBus.Properties";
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
const SERVICES_COME_AND_GO: ExactCall = ExactCall::Match {
    bus: Bus::System,
    sender: Some(BUS_DAEMON),
    path: Some(BUS_PATH),
    interface: Some(BUS_DAEMON),
    member: Some("NameOwnerChanged"),
};

/// Every part, and each call that reaches it. A system bus call names its
/// service, and a spawn runs from `PATH`, so a page names no service or
/// program of its own. On the session bus, a call reaches only the bus itself
/// or an MPRIS player.
const PARTS: &[Listed] = &[
    Listed {
        part: Part::Battery,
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
                sender: Some(UPOWER),
                path: Some(DISPLAY_DEVICE),
                interface: Some(PROPERTIES),
                member: Some("PropertiesChanged"),
            },
        ],
        unlocked: &[],
    },
    Listed {
        part: Part::Brightness,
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
            // properties, a claim that keeps it reading, and changes to them.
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
            ExactCall::Match {
                bus: Bus::System,
                sender: Some(SENSOR_PROXY),
                path: Some(SENSORS),
                interface: Some(PROPERTIES),
                member: Some("PropertiesChanged"),
            },
        ],
        unlocked: &[],
    },
    Listed {
        part: Part::Sound,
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
        part: Part::Bluetooth,
        always: &[
            SERVICES_COME_AND_GO,
            // Bluetooth adapters, connected devices and their batteries. Reads BlueZ's
            // objects.
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(BLUEZ),
                path: Word::Is("/"),
                interface: "org.freedesktop.DBus.ObjectManager",
                member: "GetManagedObjects",
                signature: "",
                body: &[],
            },
            // Changes to them. Hears BlueZ's signals only.
            ExactCall::Match {
                bus: Bus::System,
                sender: Some(BLUEZ),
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
        part: Part::Media,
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
            // Names that come and go, so a player that starts or quits is seen.
            ExactCall::Match {
                bus: Bus::Session,
                sender: Some(BUS_DAEMON),
                path: Some(BUS_PATH),
                interface: Some(BUS_DAEMON),
                member: Some("NameOwnerChanged"),
            },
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
                path: Some(MPRIS_PATH),
                interface: None,
                member: None,
            },
        ],
        unlocked: &[],
    },
];

/// The parts `request` reaches, none when it is broad. A request more than one
/// part lists needs any one of them.
pub fn parts_of(request: &SystemRequest) -> impl Iterator<Item = Part> + '_ {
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
        .chain(own_part(request))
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

/// The part a request reaches by its kind or its path.
fn own_part(request: &SystemRequest) -> Option<Part> {
    match request {
        SystemRequest::Loudness { .. } => Some(Part::Sound),
        SystemRequest::WatchDevices { .. } => Some(Part::Hardware),
        SystemRequest::ReadFile { path, .. }
        | SystemRequest::ReadDir { path }
        | SystemRequest::Stat { path }
        | SystemRequest::Watch { path }
            if is_in_sys(path) =>
        {
            Some(Part::Hardware)
        }
        _ => None,
    }
}
