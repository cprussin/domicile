//! Which part of the system each request reaches: every call the libraries
//! record sending reaches its library's part, and anything else reaches none.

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
    spawn_with(argv, &[("LC_ALL", "C")])
}

fn spawn_with(argv: &[&str], env: &[(&str, &str)]) -> SystemRequest {
    SystemRequest::Spawn {
        argv: argv.iter().map(|word| word.to_string()).collect(),
        cwd: None,
        env: env
            .iter()
            .map(|(name, value)| (name.to_string(), value.to_string()))
            .collect(),
        stdin: false,
    }
}

fn part(library: &str) -> Part {
    match library {
        "system-battery" => Part::Battery,
        "system-backlight" => Part::Brightness,
        "system-audio" => Part::Sound,
        "system-bluetooth" => Part::Bluetooth,
        "system-network" => Part::Network,
        "miracast" => Part::Casting,
        "idle-inhibitor" => Part::KeepingAwake,
        "system-apps" => Part::WebPages,
        "dbusmenu" => Part::Menus,
        "icon-theme" => Part::IconTheme,
        "mail-notices" => Part::Notifying,
        "system-media" => Part::Media,
        other => panic!("no part for {other}"),
    }
}

#[test]
fn each_library_reaches_its_own_part() {
    for line in ALWAYS.lines().chain(UNLOCKED.lines()) {
        let Recorded { library, request } = serde_json::from_str(line).expect("a recorded call");
        let reached = parts(&request);
        assert!(reached.contains(&part(&library)), "{line}");
        // Libraries share one call: a service of theirs came or went.
        assert!(
            reached.len() == 1 || line.contains("NameOwnerChanged"),
            "{line}"
        );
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
fn a_near_miss_of_the_network_reaches_none() {
    const NM: &str = "org.freedesktop.NetworkManager";
    const ROOT: &str = "/org/freedesktop/NetworkManager";
    let device = "/org/freedesktop/NetworkManager/Devices/3";
    let point = "/org/freedesktop/NetworkManager/AccessPoint/1";
    let profile = "/org/freedesktop/NetworkManager/Settings/4";
    let add = |settings: &str| {
        network(
            ROOT,
            NM,
            "AddAndActivateConnection",
            "a{sa{sv}}oo",
            &format!(r#"[{settings},"{device}","{point}"]"#),
        )
    };
    let near = [
        // Every setting of a profile, among them its DNS servers.
        network(
            profile,
            "org.freedesktop.NetworkManager.Settings.Connection",
            "Update",
            "a{sa{sv}}",
            "[{}]",
        ),
        // The passwords of one.
        network(
            profile,
            "org.freedesktop.NetworkManager.Settings.Connection",
            "GetSecrets",
            "s",
            r#"["802-11-wireless-security"]"#,
        ),
        add(r#"{"ipv4":{"dns-search":{"signature":"as","value":["example.com"]}}}"#),
        add(r#"{"802-11-wireless-security":{}}"#),
        add(
            r#"{"802-11-wireless-security":{"psk":{"signature":"s","value":"hunter22"}},"ipv4":{}}"#,
        ),
        add(
            r#"{"802-11-wireless-security":{"key-mgmt":{"signature":"s","value":"wpa-eap"},"psk":{"signature":"s","value":"hunter22"}}}"#,
        ),
        network(ROOT, NM, "Sleep", "b", "[true]"),
        spawn_with(&["curl", "http://example.com"], &[]),
        spawn_with(&["ip", "-j", "link", "set", "wlan0", "down"], &[]),
        spawn_with(&["iwctl", "known-networks", "Home", "forget"], &[]),
    ];
    for request in &near {
        assert_eq!(parts(request), [], "{request:?}");
    }
}

#[test]
fn a_near_miss_of_keeping_awake_reaches_none() {
    let inhibit = |body: &str| SystemRequest::DbusCall {
        bus: Bus::Session,
        destination: "org.freedesktop.portal.Desktop".into(),
        path: "/org/freedesktop/portal/desktop".into(),
        interface: "org.freedesktop.portal.Inhibit".into(),
        member: "Inhibit".into(),
        signature: "sua{sv}".into(),
        body: body.into(),
    };
    let near = [
        // Signing out, switching users and suspending too.
        r#"["",15,{"reason":{"signature":"s","value":"x"}}]"#,
        r#"["",8,{"handle_token":{"signature":"s","value":"x"}}]"#,
        r#"["",8,{"reason":{"signature":"s","value":1}}]"#,
        r#"["",8]"#,
    ];
    for body in near {
        assert_eq!(parts(&inhibit(body)), [], "{body}");
    }
}

#[test]
fn a_near_miss_of_notifying_reaches_none() {
    let notify = |body: &str| SystemRequest::DbusCall {
        bus: Bus::Session,
        destination: "org.freedesktop.Notifications".into(),
        path: "/org/freedesktop/Notifications".into(),
        interface: "org.freedesktop.Notifications".into(),
        member: "Notify".into(),
        signature: "susssasa{sv}i".into(),
        body: body.into(),
    };
    let near = [
        // In place of another application's.
        r#"["Work",4,"mail","a","b",["default","Open"],{"image-path":{"signature":"s","value":"gmail"}},-1]"#,
        // The server reads a file named as the picture, and the shell sees it.
        r#"["Work",0,"mail","a","b",["default","Open"],{"image-path":{"signature":"s","value":"/home/me/scan.png"}},-1]"#,
        r#"["Work",0,"mail","a","b",["default","Open"],{"image-path":{"signature":"s","value":"file:///home/me/scan.png"}},-1]"#,
        r#"["Work",0,"/home/me/scan.png","a","b",["default","Open"],{"image-path":{"signature":"s","value":"gmail"}},-1]"#,
        // As another application.
        r#"["Work",0,"mail","a","b",["default","Open"],{"image-path":{"signature":"s","value":"gmail"},"desktop-entry":{"signature":"s","value":"bank"}},-1]"#,
        // With a button of its own.
        r#"["Work",0,"mail","a","b",["default","Open","pay","Pay"],{"image-path":{"signature":"s","value":"gmail"}},-1]"#,
    ];
    for body in near {
        assert_eq!(parts(&notify(body)), [], "{body}");
    }
}

#[test]
fn a_near_miss_of_a_web_page_reaches_none() {
    let recorded = UNLOCKED
        .lines()
        .map(|line| serde_json::from_str::<Recorded>(line).expect("a recorded call"))
        .find(|recorded| recorded.library == "system-apps")
        .expect("a recorded fetch");
    let SystemRequest::Spawn { argv, .. } = recorded.request else {
        panic!("a fetch runs curl");
    };
    let run = |argv: &[&str]| parts(&spawn_with(argv, &[]));
    let argv: Vec<&str> = argv.iter().map(String::as_str).collect();
    let options = &argv[..argv.len() - 1];
    assert_eq!(run(&argv), [Part::WebPages]);
    for near in [
        [options, &["file:///etc/passwd"][..]].concat(),
        [options, &["https://a.example/", "https://b.example/"][..]].concat(),
        // Sends a file.
        [&argv[..1], &["--upload-file", "/etc/passwd"], &argv[1..]].concat(),
        // Follows a redirect to a file.
        argv.iter()
            .copied()
            .filter(|arg| !["--proto-redir", "=http,https"].contains(arg))
            .collect(),
    ] {
        assert_eq!(run(&near), [], "{near:?}");
    }
}

#[test]
fn a_near_miss_of_a_menu_reaches_none() {
    let menu =
        |interface: &str, member: &str, signature: &str, body: &str| SystemRequest::DbusCall {
            bus: Bus::Session,
            destination: ":1.42".into(),
            path: "/MenuBar".into(),
            interface: interface.into(),
            member: member.into(),
            signature: signature.into(),
            body: body.into(),
        };
    let layout = r#"[0,-1,[]]"#;
    assert_eq!(
        parts(&menu("com.canonical.dbusmenu", "GetLayout", "iias", layout)),
        [Part::Menus]
    );
    let near = [
        menu("org.kde.StatusNotifierItem", "GetLayout", "iias", layout),
        menu(
            "com.canonical.dbusmenu",
            "GetLayout",
            "iias",
            r#"[0,-1,["label"]]"#,
        ),
        menu(
            "com.canonical.dbusmenu",
            "GetProperty",
            "is",
            r#"[0,"label"]"#,
        ),
        menu(
            "com.canonical.dbusmenu",
            "Event",
            "isvu",
            r#"[1,"clicked",{"signature":"s","value":"x"},0]"#,
        ),
        // Every application's signals.
        SystemRequest::DbusMatch {
            bus: Bus::Session,
            sender: None,
            path: Some("/MenuBar".into()),
            interface: Some("com.canonical.dbusmenu".into()),
            member: None,
        },
    ];
    for request in &near {
        assert_eq!(parts(request), [], "{request:?}");
    }
}

/// A call to NetworkManager.
fn network(
    path: &str,
    interface: &str,
    member: &str,
    signature: &str,
    body: &str,
) -> SystemRequest {
    SystemRequest::DbusCall {
        bus: Bus::System,
        destination: "org.freedesktop.NetworkManager".into(),
        path: path.into(),
        interface: interface.into(),
        member: member.into(),
        signature: signature.into(),
        body: body.into(),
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
