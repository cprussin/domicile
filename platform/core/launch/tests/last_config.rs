//! What a login starts on when the usual config has a mistake.

use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use domicile_launch::last_config::passed_over;

const LIGHT: &str = r#"{"theme":{"mode":"light"}}"#;
const DARK: &str = r#"{"theme":{"mode":"dark"}}"#;
const A_MISTAKE: &str = r#"{"theme":{"mode":"#;

fn file(directory: &tempfile::TempDir, name: &str, text: &str) -> PathBuf {
    let path = directory.path().join(name);
    std::fs::write(&path, text).expect("it is written");
    path
}

#[test]
fn a_desktop_on_its_config_passed_nothing_over() {
    let directory = tempfile::tempdir().expect("a directory");
    // The compositor keeps the config's keys without its layout.
    let config = file(
        &directory,
        "domicile.json",
        "{ \"theme\": {\n\"mode\": \"dark\" } }",
    );
    let last = file(&directory, "last-config.json", DARK);

    assert_eq!(passed_over(&config, &last), None);
}

#[test]
fn a_config_passed_over_is_told_with_why() {
    let directory = tempfile::tempdir().expect("a directory");
    let config = file(&directory, "domicile.json", A_MISTAKE);
    let last = file(&directory, "last-config.json", LIGHT);

    let why = passed_over(&config, &last).expect("it was passed over");

    assert!(why.contains("line 1"), "{why}");
}

/// Only the compositor asks xkb, so the config loads here.
#[test]
fn a_config_with_an_unknown_layout_was_passed_over() {
    let directory = tempfile::tempdir().expect("a directory");
    let config = file(
        &directory,
        "domicile.json",
        r#"{"input":{"keyboard":{"xkb_layout":"nonsense"}}}"#,
    );
    let last = file(&directory, "last-config.json", LIGHT);

    let why = passed_over(&config, &last).expect("it was passed over");

    assert!(why.contains("keyboard layout"), "{why}");
}

const ENGINE: &str = r#"#!/bin/sh
for given in "$@"; do
  case "$given" in --domicile-broker-socket=*) : > "${given#*=}" ;; esac
done
exec sleep 60
"#;

/// Says what it is run with.
const COMPOSITOR: &str = r#"#!/bin/sh
printf '%s\n' "$@" > "$HOME/said.new"
mv "$HOME/said.new" "$HOME/said"
exec sleep 60
"#;

/// A shell builder that fails, as on a typo in what it builds.
const BUILDS_NOTHING: &str = r#"#!/bin/sh
echo '{"step":"failed","why":"Unexpected end of file"}'
exit 1
"#;

/// One that evaluates a config module, and then does not build its shell.
const ONLY_EVALUATES: &str = r#"#!/bin/sh
case "$1" in
  --evaluate) echo '{}' > "$HOME/config.json"
    echo '{"step":"evaluated","cached":false,"config":"'"$HOME"'/config.json"}' ;;
  *) echo '{"step":"failed","why":"Unexpected end of file"}'; exit 1 ;;
esac
"#;

/// A `domicile` run with stand-ins for the engine and the compositor.
struct Login {
    home: tempfile::TempDir,
    desktop: Child,
}

impl Login {
    /// With `config` as `domicile.json`.
    fn with(config: &str, last: Option<&str>, given: &[&str]) -> Login {
        Login::with_files(&[("domicile.json", config)], BUILDS_NOTHING, last, given)
    }

    /// With `config` files, and `builder` as the shell builder.
    fn with_files(
        config: &[(&str, &str)],
        builder: &str,
        last: Option<&str>,
        given: &[&str],
    ) -> Login {
        let home = tempfile::tempdir().expect("a directory");
        let at = |name: &str| home.path().join(name);
        for made in [
            "config/domicile",
            "engine",
            "run",
            "shells/manganese",
            "state/domicile",
        ] {
            std::fs::create_dir_all(at(made)).expect("a directory");
        }
        program(&at("engine/chrome"), ENGINE);
        program(&at("compositor"), COMPOSITOR);
        std::fs::write(at("shells/manganese/shell.js"), "export {};\n").expect("a shell");
        program(&at("builder"), builder);
        for (name, text) in config {
            std::fs::write(at("config/domicile").join(name), text).expect("a config");
        }
        std::fs::write(at("broken.json"), A_MISTAKE).expect("a config");
        if let Some(last) = last {
            std::fs::write(at("state/domicile/last-config.json"), last).expect("a last config");
        }
        let desktop = Command::new(env!("CARGO_BIN_EXE_domicile"))
            .args(given)
            .current_dir(home.path())
            .env_clear()
            .env("PATH", std::env::var_os("PATH").expect("there is a PATH"))
            .env("DOMICILE_BUILDER", at("builder"))
            .env("DOMICILE_COMPOSITOR", at("compositor"))
            .env("DOMICILE_ENGINE", at("engine"))
            .env("DOMICILE_SHELLS", at("shells"))
            .env("HOME", home.path())
            .env("OZONE", "headless")
            .env("XDG_CONFIG_HOME", at("config"))
            .env("XDG_RUNTIME_DIR", at("run"))
            .env("XDG_STATE_HOME", at("state"))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(std::fs::File::create(at("stderr")).expect("a file"))
            .spawn()
            .expect("domicile starts");
        Login { home, desktop }
    }

    /// What the compositor is run with, or why the run ended without one.
    fn compositor_said(&mut self) -> Result<Vec<String>, String> {
        let asked = Instant::now();
        while asked.elapsed() < Duration::from_secs(60) {
            if let Ok(said) = std::fs::read_to_string(self.at("said")) {
                return Ok(said.lines().map(str::to_string).collect());
            }
            if self.desktop.try_wait().expect("it is ours").is_some() {
                return Err(std::fs::read_to_string(self.at("stderr")).expect("it is there"));
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        panic!("the compositor did not start");
    }

    fn at(&self, name: &str) -> PathBuf {
        self.home.path().join(name)
    }
}

impl Drop for Login {
    fn drop(&mut self) {
        // SAFETY: a signal to our own unreaped child.
        unsafe { libc::kill(self.desktop.id() as libc::pid_t, libc::SIGTERM) };
        let _ = self.desktop.wait();
    }
}

fn program(path: &Path, text: &str) {
    std::fs::write(path, text).expect("it is written");
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).expect("it runs");
}

/// What `flag` is given in `said`.
fn given<'a>(said: &'a [String], flag: &str) -> Option<&'a str> {
    let at = said.iter().position(|argument| argument == flag)?;
    said.get(at + 1).map(String::as_str)
}

#[test]
fn a_login_with_a_mistake_starts_on_the_last_config() {
    let last = r#"{"shell":"@domicile-desktop/manganese"}"#;
    for last in [Some(last), None] {
        let mut login = Login::with(A_MISTAKE, last, &[]);

        let said = login.compositor_said().expect("the compositor starts");

        // It is given the config too, which it watches for the fix.
        let config = login.at("config/domicile/domicile.json");
        assert_eq!(given(&said, "--config"), config.to_str());
        let kept = login.at("state/domicile/last-config.json");
        assert_eq!(given(&said, "--kept-config"), kept.to_str());
        assert_eq!(given(&said, "--config-may-not-load"), Some("yes"));
    }
}

#[test]
fn a_login_with_two_configs_starts_on_the_last_config() {
    let files = [("domicile.tsx", "export {}"), ("domicile.json", DARK)];
    for last in [Some(LIGHT), None] {
        let mut login = Login::with_files(&files, BUILDS_NOTHING, last, &[]);

        let said = login.compositor_said().expect("the compositor starts");

        // Not the last config itself, which the compositor writes and would
        // take for an edit.
        let config = given(&said, "--config").expect("it is given a config");
        assert_eq!(std::fs::read_to_string(config).ok().as_deref(), last);
        let kept = login.at("state/domicile/last-config.json");
        assert_eq!(given(&said, "--kept-config"), kept.to_str());
        assert_eq!(given(&said, "--config-may-not-load"), Some("yes"));
    }
}

#[test]
fn a_mistake_in_a_config_named_at_a_terminal_is_refused() {
    let mut login = Login::with("{}", Some(LIGHT), &["--config", "broken.json"]);

    let why = login.compositor_said().expect_err("it is refused");

    assert!(why.contains("broken.json does not parse"), "{why}");
}

#[test]
fn a_config_module_or_shell_that_does_not_build_starts_domiciles_own() {
    for (name, config, builder) in [
        ("domicile.tsx", "export const Shell = (", BUILDS_NOTHING),
        ("domicile.tsx", "export const Shell = 1", ONLY_EVALUATES),
        ("domicile.json", r#"{"shell":"./mine.tsx"}"#, BUILDS_NOTHING),
        (
            "domicile.json",
            r#"{"shell":"./missing.tsx"}"#,
            BUILDS_NOTHING,
        ),
    ] {
        let files = [(name, config), ("mine.tsx", "export const Shell = (")];
        let mut login = Login::with_files(&files, builder, Some(LIGHT), &[]);

        let said = login.compositor_said().expect("the compositor starts");

        assert_eq!(given(&said, "--config-may-not-load"), Some("yes"));
    }
}

#[test]
fn a_shell_named_at_a_terminal_that_does_not_build_is_refused() {
    let files = [("mine.tsx", "export const Shell = (")];
    let given = ["config/domicile/mine.tsx"];
    let mut login = Login::with_files(&files, BUILDS_NOTHING, Some(LIGHT), &given);

    let why = login.compositor_said().expect_err("it is refused");

    assert!(why.contains("Unexpected end of file"), "{why}");
}
