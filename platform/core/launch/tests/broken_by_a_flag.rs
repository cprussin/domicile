//! A desktop whose engine dies of a chosen Chromium flag starts it again
//! without the flags, however far the engine got.

use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// An engine that notes each start, opens its broker socket and then dies
/// with `status`, unless it starts without the flags.
fn an_engine(starts: &Path, status: i32) -> String {
    format!(
        r#"#!/bin/sh
given=" $* "
socket="${{given#* --domicile-broker-socket=}}"
: >"${{socket%% *}}"
case "$given" in
*" --no-experiments "*) echo without >>{starts}; exec sleep 600 ;;
*) echo with >>{starts}; sleep 0.3; exit {status} ;;
esac
"#,
        starts = starts.display()
    )
}

fn program(at: &Path, script: &str) {
    std::fs::write(at, script).expect("a script");
    std::fs::set_permissions(at, std::fs::Permissions::from_mode(0o755)).expect("it can run");
}

/// A compositor that never comes up.
const STARTING: &str = "#!/bin/sh\nexec sleep 600\n";

/// Runs a desktop with a flag chosen, on `engine` and `compositor`, until the
/// engine starts without the flags. Returns every start.
fn starts_until_without(engine: impl Fn(&Path) -> String, compositor: &str) -> String {
    let desk = tempfile::tempdir().expect("a directory");
    let at = |name: &str| desk.path().join(name);
    let profile = at("state/domicile/profile");
    for directory in [&profile, &at("engine"), &at("run"), &at("shell")] {
        std::fs::create_dir_all(directory).expect("a directory");
    }
    std::fs::write(
        profile.join("Local State"),
        r#"{"browser":{"enabled_labs_experiments":["overlay-scrollbars@1"]}}"#,
    )
    .expect("the engine's preferences");
    std::fs::write(at("shell/shell.js"), "export {};\n").expect("a shell");
    // The user agreed to it before.
    std::fs::write(
        at("state/domicile/shell-answers.json"),
        format!(
            r#"{{"shells":{{"{}":{{}}}}}}"#,
            at("shell/shell.js").display()
        ),
    )
    .expect("the user's answers");
    let starts = at("starts");
    program(&at("engine/chrome"), &engine(&starts));
    program(&at("compositor"), compositor);

    let mut desktop = Command::new(env!("CARGO_BIN_EXE_domicile"))
        .arg(at("shell/shell.js"))
        .env("HOME", desk.path())
        .env("XDG_CONFIG_HOME", at("config"))
        .env("XDG_DATA_HOME", at("data"))
        .env("XDG_RUNTIME_DIR", at("run"))
        .env("XDG_STATE_HOME", at("state"))
        .env("DOMICILE_COMPOSITOR", at("compositor"))
        .env("DOMICILE_ENGINE", at("engine"))
        .env("DOMICILE_OWN_SCREEN", at("own-screen"))
        .env("OZONE", "headless")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .expect("the desktop starts");
    let noted = || std::fs::read_to_string(&starts).unwrap_or_default();
    let started = Instant::now();
    while !noted().contains("without")
        && started.elapsed() < Duration::from_secs(60)
        && desktop.try_wait().expect("it can be waited on").is_none()
    {
        std::thread::sleep(Duration::from_millis(50));
    }
    // SAFETY: signals this test's own child, which has not been reaped unless
    // it ended by itself.
    unsafe { libc::kill(desktop.id() as libc::pid_t, libc::SIGTERM) };
    desktop.wait().expect("the desktop stops");
    noted()
}

#[test]
fn an_engine_that_cannot_draw_as_the_compositor_starts_starts_without_the_flags() {
    assert_eq!(
        starts_until_without(|starts| an_engine(starts, 69), STARTING),
        "with\nwithout\n"
    );
}

#[test]
fn an_engine_that_crashes_twice_as_the_compositor_starts_starts_without_the_flags() {
    assert_eq!(
        starts_until_without(|starts| an_engine(starts, 1), STARTING),
        "with\nwith\nwithout\n"
    );
}

#[test]
fn an_engine_that_cannot_draw_while_the_compositor_is_replaced_starts_without_the_flags() {
    // Comes up, then crashes. The engine dies in the wait before the next one.
    let compositor = r#"#!/bin/sh
while [ "$1" != --session ]; do shift; done
: >"$2"
sleep 0.5
exit 1
"#;
    let engine = |starts: &Path| an_engine(starts, 69).replace("sleep 0.3", "sleep 1");

    assert_eq!(starts_until_without(engine, compositor), "with\nwithout\n");
}
