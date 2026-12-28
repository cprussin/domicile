//! Running a desktop out of the user's sight, with a stand-in `domicile`.

use std::io::{Read, Write};
use std::net::TcpStream;
use std::os::unix::fs::PermissionsExt;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use domicile_assistant::tryout::{Tried, Tries, TryOut};
use tempfile::TempDir;

/// A `domicile` that writes what it was run with, does `desktop` as the desktop
/// it starts, and `takes` one it is given to serve.
fn domicile(desktop: &str, takes: &str) -> (TempDir, TryOut) {
    let dir = tempfile::tempdir().expect("a directory");
    let script = dir.path().join("domicile");
    let at = dir.path().display();
    std::fs::write(
        &script,
        format!(
            "#!/bin/sh\n\
             echo \"$*\" >> {at}/ran\n\
             case $1 in\n\
             monitor) echo virtual-1; read -r _ ;;\n\
             open) ;;\n\
             screenshot) printf picture > \"$4\" ;;\n\
             load-shell | try-shell) {takes} ;;\n\
             *) cp $HOME/.local/state/domicile/shell-answers.json {at}/answers; env > {at}/env; {desktop}; exec sleep 60 ;;\n\
             esac\n"
        ),
    )
    .unwrap();
    std::fs::set_permissions(&script, std::fs::Permissions::from_mode(0o755)).unwrap();
    let start = move || {
        let mut command = Command::new(&script);
        // As a session has them.
        command
            .env("WAYLAND_DISPLAY", "wayland-0")
            .env("DOMICILE_SOCK", "/theirs");
        command
    };
    let tries = TryOut::new(Arc::new(start), dir.path().join("cache"));
    (dir, tries)
}

const UP: &str = "echo 'domicile is up. Point it with DOMICILE_SOCK=/desk.sock'";

fn harbor() -> PathBuf {
    PathBuf::from("/desktops/harbor")
}

#[test]
fn a_desktop_that_runs_answers_its_picture_and_its_pages_errors() {
    let error = "[1:1:ERROR:CONSOLE:9] \"no x\", source: domicile://shell-0a/shell.js (9)";
    let elsewhere = "[1:1:ERROR:CONSOLE:9] \"no y\", source: http://notes.example/ (1)";
    let (dir, tries) = domicile(
        &format!("echo '{error}' >&2; echo '{error}' >&2; echo '{elsewhere}' >&2; {UP}"),
        "true",
    );

    assert_eq!(
        tries.try_out(&harbor()),
        Ok(Tried {
            errors: vec!["\"no x\", source: domicile://shell-0a/shell.js (9)".into()],
            picture: b"picture".to_vec(),
        })
    );
    let ran = std::fs::read_to_string(dir.path().join("ran")).unwrap();
    let asked: Vec<&str> = ran
        .lines()
        .filter_map(|line| line.split(' ').next())
        .skip(1)
        .collect();
    assert_eq!(
        asked,
        [
            "monitor",
            "load-shell",
            "open",
            "open",
            "open",
            "screenshot"
        ]
    );
    let answers = std::fs::read_to_string(dir.path().join("answers")).unwrap();
    assert!(
        answers.contains(r#""/desktops/harbor":{}"#),
        "nobody is there to agree to it"
    );
    assert!(ran.contains("load-shell /desktops/harbor/src/index.tsx\n"));
}

#[test]
fn a_desktop_that_does_not_build_says_why() {
    let (_dir, tries) = domicile(
        UP,
        "echo 'building' >&2; echo 'error: the shell did not build: index.tsx:1:2: Unexpected ;' >&2; exit 1",
    );
    assert_eq!(
        tries.try_out(&harbor()),
        Err("error: the shell did not build: index.tsx:1:2: Unexpected ;".into())
    );
}

/// The desktop was not seen by the user yet, so it gets nothing of theirs.
#[test]
fn a_desktop_runs_off_the_users_session_and_the_network() {
    // It asks the proxy for a page the way the engine would, and keeps the
    // answers.
    let (dir, tries) = domicile(UP, "true");
    let env = dir.path().join("env");
    let asking = thread::spawn(move || {
        let deadline = Instant::now() + Duration::from_secs(10);
        let proxy = loop {
            let env = std::fs::read_to_string(&env).unwrap_or_default();
            let proxy = env.split_whitespace().find_map(|word| {
                word.split_once("--proxy-server=")
                    .map(|(_, at)| at.to_string())
            });
            // Its last line is there once it is all written.
            if let Some(proxy) = proxy.filter(|_| env.ends_with('\n')) {
                break proxy;
            }
            assert!(Instant::now() < deadline, "it never ran");
            thread::sleep(Duration::from_millis(5));
        };
        let ask = |line: &str| {
            let mut to = TcpStream::connect(&proxy).expect("the proxy answers");
            write!(to, "{line} HTTP/1.1\r\nhost: x\r\n\r\n").unwrap();
            let mut answer = String::new();
            to.read_to_string(&mut answer).unwrap();
            answer
        };
        (
            ask("GET http://notes.example/"),
            ask("GET http://elsewhere.example/?private"),
            ask("CONNECT elsewhere.example:443"),
        )
    });
    tries.try_out(&harbor()).unwrap();

    let (sample, elsewhere, connect) = asking.join().unwrap();
    assert!(sample.starts_with("HTTP/1.1 200") && sample.contains("<title>Notes"));
    assert!(elsewhere.starts_with("HTTP/1.1 404"));
    assert!(connect.starts_with("HTTP/1.1 404"));

    let env = std::fs::read_to_string(dir.path().join("env")).unwrap();
    let value = |name: &str| {
        env.lines()
            .find_map(|line| line.strip_prefix(&format!("{name}=")))
            .map(str::to_string)
    };
    let home = value("HOME").unwrap();
    assert_ne!(Some(&home), std::env::var("HOME").ok().as_ref());
    assert_eq!(value("XDG_RUNTIME_DIR"), Some(format!("{home}/run")));
    assert_eq!(value("XDG_DATA_DIRS"), Some(format!("{home}/data")));
    let no_bus = Some(format!("unix:path={home}/no-bus"));
    assert_eq!(value("DBUS_SESSION_BUS_ADDRESS"), no_bus);
    assert_eq!(value("DBUS_SYSTEM_BUS_ADDRESS"), no_bus);
    assert_eq!(value("OZONE").as_deref(), Some("headless"));
    assert_eq!(value("DOMICILE_SOCK"), None);
    assert_eq!(value("WAYLAND_DISPLAY"), None);
    assert!(!PathBuf::from(home).exists(), "its home goes with it");
}

#[test]
fn a_desk_that_does_not_start_says_why() {
    let (_dir, tries) = domicile("echo 'error: no engine' >&2; exit 1", "true");
    assert_eq!(tries.try_out(&harbor()), Err("error: no engine".into()));
}

#[test]
fn ending_it_stops_the_desktop_and_shows_none() {
    let (dir, tries) = domicile("true", "true");
    let ends = tries.clone();
    let ran = dir.path().join("ran");
    let ending = thread::spawn(move || {
        let deadline = Instant::now() + Duration::from_secs(10);
        while !ran.exists() {
            assert!(Instant::now() < deadline, "it never ran");
            thread::sleep(Duration::from_millis(5));
        }
        ends.end();
    });
    let began = Instant::now();
    assert_eq!(tries.try_out(&harbor()), Err("It was stopped.".into()));
    assert!(began.elapsed() < Duration::from_secs(20));
    ending.join().unwrap();

    std::fs::remove_file(dir.path().join("ran")).unwrap();
    assert_eq!(tries.show(&harbor()), Err("It was stopped.".into()));
}

#[test]
fn showing_a_desktop_tries_it_on_the_users_own_desk() {
    let (dir, tries) = domicile(UP, "true");
    assert_eq!(tries.show(&harbor()), Ok(()));
    assert_eq!(
        std::fs::read_to_string(dir.path().join("ran")).unwrap(),
        "try-shell /desktops/harbor/src/index.tsx\n"
    );

    let (_dir, tries) = domicile(UP, "echo 'error: no desktop is running here' >&2; exit 1");
    assert_eq!(
        tries.show(&harbor()),
        Err("error: no desktop is running here".into())
    );
}

/// An engine writes its history as it ends.
#[test]
fn nothing_a_desktop_writes_as_it_ends_is_left_behind() {
    let (dir, tries) = domicile(
        &format!("trap 'mkdir -p $HOME/late; exit' TERM; {UP}; while :; do sleep 0.05; done"),
        "true",
    );
    tries.try_out(&harbor()).unwrap();
    let env = std::fs::read_to_string(dir.path().join("env")).unwrap();
    let home = env
        .lines()
        .find_map(|line| line.strip_prefix("HOME="))
        .expect("it has a home");
    assert!(!PathBuf::from(home).exists());
}
