//! Which part of the system each request reaches: every call the libraries
//! record sending reaches its library's part, and anything else reaches none.

use std::collections::BTreeMap;
use std::fs;

use domicile_host::system_parts::{parts_of, Part};
use domicile_protocol::{Bus, SystemRequest};

const RECORDED: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../protocol/wire/lock-screen-readouts.jsonl"
);

#[derive(serde::Deserialize)]
struct Recorded {
    library: String,
    request: SystemRequest,
}

fn parts(request: &SystemRequest) -> Vec<Part> {
    parts_of(request).collect()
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
    let recorded = fs::read_to_string(RECORDED).expect("the recorded readouts");
    for line in recorded.lines() {
        let Recorded { library, request } = serde_json::from_str(line).expect("a recorded call");
        let reached = parts(&request);
        assert!(reached.contains(&part(&library)), "{line}");
        assert!(reached.len() == 1 || reached == shared, "{line}");
    }
}

#[test]
fn a_file_a_program_or_another_service_reaches_none() {
    let broad = [
        SystemRequest::ReadFile {
            path: ".ssh/id_ed25519".into(),
            offset: 0,
            length: None,
        },
        SystemRequest::Spawn {
            argv: vec![
                "pactl".into(),
                "load-module".into(),
                "module-pipe-sink".into(),
            ],
            cwd: None,
            env: BTreeMap::from([("LC_ALL".into(), "C".into())]),
            stdin: false,
        },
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
