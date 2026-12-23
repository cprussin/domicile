//! Which part of the system each request reaches: every call the libraries
//! record sending reaches its library's part, and anything else reaches none.

use std::collections::BTreeMap;

use domicile_host::system::{reach, Reach};
use domicile_host::system_parts::{parts_of, Part};
use domicile_protocol::{Bus, SoundSource, SystemRequest};

/// What the libraries send whether or not the desktop is locked.
const ALWAYS: &str = include_str!("../../protocol/wire/lock-screen-readouts.jsonl");
/// What they send only on an unlocked one.
const UNLOCKED: &str = include_str!("../../protocol/wire/system-parts.jsonl");

#[derive(serde::Deserialize)]
struct Recorded {
    library: String,
    request: SystemRequest,
}

fn parts(request: &SystemRequest) -> Vec<Part> {
    parts_of(request).collect()
}

/// A run of `argv` as `system-audio` runs one.
fn spawn(argv: &[&str]) -> SystemRequest {
    SystemRequest::Spawn {
        argv: argv.iter().map(|word| word.to_string()).collect(),
        cwd: None,
        env: BTreeMap::from([("LC_ALL".into(), "C".into())]),
        stdin: false,
    }
}

fn part(library: &str) -> Part {
    match library {
        "system-battery" => Part::Battery,
        "system-backlight" => Part::Brightness,
        "system-audio" => Part::Sound,
        "system-bluetooth" => Part::Bluetooth,
        "system-media" => Part::Media,
        other => panic!("no part for {other}"),
    }
}

#[test]
fn each_library_reaches_its_own_part() {
    // The one call three libraries share: a service of theirs came or went.
    let shared = [Part::Battery, Part::Brightness, Part::Bluetooth];
    for line in ALWAYS.lines().chain(UNLOCKED.lines()) {
        let Recorded { library, request } = serde_json::from_str(line).expect("a recorded call");
        let reached = parts(&request);
        assert!(reached.contains(&part(&library)), "{line}");
        assert!(reached.len() == 1 || reached == shared, "{line}");
    }
}

#[test]
fn a_locked_desktop_refuses_the_unlocked_calls() {
    for line in UNLOCKED.lines() {
        let Recorded { request, .. } = serde_json::from_str(line).expect("a recorded call");
        assert!(matches!(reach(&request), Reach::Acts), "{line}");
    }
}

#[test]
fn a_near_miss_of_the_mixer_reaches_none() {
    let near: &[&[&str]] = &[
        // Without `--`, a name could be read as an option.
        &["pactl", "set-source-mute", "mic", "0"],
        &["pactl", "--", "set-source-mute", "mic", "toggle"],
        &["pactl", "--", "set-source-volume", "mic", "+10%"],
        &["pactl", "--", "set-default-sink", ""],
        &["pactl", "--", "set-default-sink", "speakers", "more"],
        &["pactl", "--", "upload-sample", "/etc/passwd"],
        &["/tmp/pactl", "--", "set-default-sink", "speakers"],
        &["parec", "--device=mic"],
    ];
    for argv in near {
        assert_eq!(parts(&spawn(argv)), [], "{argv:?}");
    }
}

#[test]
fn a_near_miss_of_bluetooth_reaches_none() {
    const PROPERTIES: &str = "org.freedesktop.DBus.Properties";
    const DEVICE: &str = "org.bluez.Device1";
    let adapter = "/org/bluez/hci0";
    let near = [
        // Sends a file to a paired device's obex service.
        (
            adapter,
            "org.bluez.obex.ObjectPush1",
            "SendFile",
            "s",
            r#"["/etc/passwd"]"#,
        ),
        (
            adapter,
            PROPERTIES,
            "Set",
            "ssv",
            r#"["org.bluez.Adapter1","Discoverable",{"signature":"b","value":true}]"#,
        ),
        (
            adapter,
            PROPERTIES,
            "Set",
            "ssv",
            r#"["org.bluez.Adapter1","Powered",true]"#,
        ),
        (
            adapter,
            PROPERTIES,
            "Set",
            "ssv",
            r#"["org.bluez.Adapter1","Powered",{"signature":"s","value":"on"}]"#,
        ),
        (
            adapter,
            PROPERTIES,
            "Set",
            "ssv",
            r#"["org.bluez.Device1","Trusted",{"signature":"b","value":false}]"#,
        ),
        // Paths outside BlueZ's objects.
        ("/org/bluez", DEVICE, "Connect", "", "[]"),
        ("/org/bluez/", DEVICE, "Connect", "", "[]"),
        ("/org/bluezz/hci0", DEVICE, "Connect", "", "[]"),
        ("/org/bluez/../systemd1", DEVICE, "Connect", "", "[]"),
        (
            adapter,
            "org.bluez.Adapter1",
            "RemoveDevice",
            "o",
            r#"["/"]"#,
        ),
    ];
    for (path, interface, member, signature, body) in near {
        let request = SystemRequest::DbusCall {
            bus: Bus::System,
            destination: "org.bluez".into(),
            path: path.into(),
            interface: interface.into(),
            member: member.into(),
            signature: signature.into(),
            body: body.into(),
        };
        assert_eq!(parts(&request), [], "{request:?}");
    }
}

#[test]
fn a_meter_reaches_sound() {
    let meter = SystemRequest::Loudness {
        source: SoundSource::Stream { index: 0 },
    };
    assert_eq!(parts(&meter), [Part::Sound]);
}

#[test]
fn only_the_kernels_files_reach_hardware() {
    let read = |path: &str| SystemRequest::ReadFile {
        path: path.into(),
        offset: 0,
        length: None,
    };
    assert_eq!(
        parts(&read("/sys/class/dmi/id/sys_vendor")),
        [Part::Hardware]
    );
    for outside in ["/sys/../etc/passwd", "/system", "sys/class", "/"] {
        assert_eq!(parts(&read(outside)), [], "{outside}");
    }
    assert_eq!(
        parts(&SystemRequest::WatchDevices {
            subsystems: vec!["sound".into()]
        }),
        [Part::Hardware]
    );
}

#[test]
fn a_file_a_program_or_another_service_reaches_none() {
    let broad = [
        SystemRequest::ReadFile {
            path: ".ssh/id_ed25519".into(),
            offset: 0,
            length: None,
        },
        spawn(&["pactl", "load-module", "module-pipe-sink"]),
        SystemRequest::DbusCall {
            bus: Bus::Session,
            destination: "org.freedesktop.systemd1".into(),
            path: "/org/freedesktop/systemd1".into(),
            interface: "org.freedesktop.systemd1.Manager".into(),
            member: "StartTransientUnit".into(),
            signature: "".into(),
            body: "[]".into(),
        },
    ];
    for request in &broad {
        assert_eq!(parts(request), [], "{request:?}");
    }
}
