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
}

/// The calls that reach one part.
struct Listed {
    part: Part,
    /// Those a locked desktop runs too.
    always: &'static [ExactCall],
}

const UPOWER: &str = "org.freedesktop.UPower";
const DISPLAY_DEVICE: &str = "/org/freedesktop/UPower/devices/DisplayDevice";
const PROPERTIES: &str = "org.freedesktop.DBus.Properties";
const BLUEZ: &str = "org.bluez";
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
                path: DISPLAY_DEVICE,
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
                path: "/org/freedesktop/login1/session/auto",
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
                path: SENSORS,
                interface: PROPERTIES,
                member: "GetAll",
                signature: "s",
                body: &[Word::Is(SENSOR_PROXY)],
            },
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(SENSOR_PROXY),
                path: SENSORS,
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
    },
    Listed {
        part: Part::Bluetooth,
        always: &[
            SERVICES_COME_AND_GO,
            // Bluetooth adapters, connected devices and their batteries. Reads BlueZ's
            // objects; pairing, connecting, power and scanning stay refused.
            ExactCall::Call {
                bus: Bus::System,
                destination: Word::Is(BLUEZ),
                path: "/",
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
    },
    Listed {
        part: Part::Media,
        always: &[
            // The session bus's names, to find the media players among them.
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Is(BUS_DAEMON),
                path: BUS_PATH,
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
                path: MPRIS_PATH,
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
                path: MPRIS_PATH,
                interface: MPRIS_PLAYER,
                member: "PlayPause",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Under(PLAYERS),
                path: MPRIS_PATH,
                interface: MPRIS_PLAYER,
                member: "Next",
                signature: "",
                body: &[],
            },
            ExactCall::Call {
                bus: Bus::Session,
                destination: Word::Under(PLAYERS),
                path: MPRIS_PATH,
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
    },
];

/// The parts `request` reaches, none when it is broad. A request more than one
/// part lists needs any one of them.
pub fn parts_of(request: &SystemRequest) -> impl Iterator<Item = Part> + '_ {
    PARTS
        .iter()
        .filter(move |listed| listed.always.iter().any(|call| fits(call, request)))
        .map(|listed| listed.part)
}

/// Whether `request` is a call a locked desktop runs.
pub(crate) fn runs_while_locked(request: &SystemRequest) -> bool {
    PARTS
        .iter()
        .flat_map(|listed| listed.always)
        .any(|call| fits(call, request))
}
