//! Which installed apps are Electron's, and which of them run on the engine.

use std::fs;
use std::os::unix::fs::PermissionsExt as _;
use std::path::{Path, PathBuf};

use domicile_config::ElectronConfig;
use domicile_control::electron_apps::InstalledElectronApp;
use domicile_launch::installed_electron_apps::{installed_electron_apps, on_the_engine};

/// A computer's desktop entries and programs, under a folder of their own.
struct Computer {
    root: tempfile::TempDir,
}

impl Computer {
    fn new() -> Self {
        Computer {
            root: tempfile::tempdir().unwrap(),
        }
    }

    fn at(&self, path: &str) -> PathBuf {
        self.root.path().join(path)
    }

    fn write(&self, path: &str, text: &str) -> PathBuf {
        let at = self.at(path);
        fs::create_dir_all(at.parent().unwrap()).unwrap();
        fs::write(&at, text).unwrap();
        at
    }

    fn program(&self, path: &str, text: &str) -> PathBuf {
        let at = self.write(path, text);
        fs::set_permissions(&at, fs::Permissions::from_mode(0o755)).unwrap();
        at
    }

    fn entry(&self, id: &str, name: &str, exec: &Path, more: &str) {
        self.write(
            &format!("share/applications/{id}"),
            &format!(
                "[Desktop Entry]\nType=Application\nName={name}\nExec={} %U\n{more}",
                exec.display()
            ),
        );
    }

    /// An app as most packages install one: its program beside `resources/`.
    fn electron_app(&self, name: &str) -> PathBuf {
        self.write(
            &format!("opt/{name}/resources/app/package.json"),
            &format!(r#"{{ "name": "{name}", "main": "main.js" }}"#),
        );
        self.program(&format!("opt/{name}/{name}"), "\x7fELF")
    }

    fn installed(&self) -> Vec<InstalledElectronApp> {
        installed_electron_apps(
            &[self.at("home/applications"), self.at("share/applications")],
            Some(&self.at("home/applications")),
            &[self.at("bin")],
        )
    }
}

fn ids(apps: &[InstalledElectronApp]) -> Vec<Vec<&str>> {
    apps.iter()
        .map(|app| app.ids.iter().map(String::as_str).collect())
        .collect()
}

fn config(apps: &[&str], except: &[&str]) -> ElectronConfig {
    let owned = |ids: &[&str]| ids.iter().map(|id| id.to_string()).collect();
    ElectronConfig {
        apps: owned(apps),
        except: owned(except),
    }
}

#[test]
fn an_electron_app_is_found_by_its_entry_and_nothing_else_is() {
    let computer = Computer::new();
    let slack = computer.electron_app("slack");
    computer.entry("slack.desktop", "Slack", &slack, "");
    let editor = computer.program("bin/editor", "\x7fELF");
    computer.entry("editor.desktop", "Editor", &editor, "");

    assert_eq!(
        computer.installed(),
        vec![InstalledElectronApp {
            ids: vec!["slack.desktop".into()],
            name: "Slack".into(),
            can_run: true,
        }]
    );
}

#[test]
fn a_program_named_alone_is_found_on_path() {
    let computer = Computer::new();
    let slack = computer.electron_app("slack");
    std::os::unix::fs::symlink(
        &slack,
        computer.program("bin/x", "").with_file_name("slack"),
    )
    .unwrap();
    computer.entry("slack.desktop", "Slack", Path::new("slack"), "");

    assert_eq!(ids(&computer.installed()), [["slack.desktop"]]);
}

#[test]
fn an_apps_entries_are_one_app_named_by_the_one_menus_show() {
    let computer = Computer::new();
    let code = computer.electron_app("code");
    computer.entry(
        "code-links.desktop",
        "Code Links",
        &code,
        "NoDisplay=true\n",
    );
    computer.entry("code.desktop", "Code", &code, "");

    let found = computer.installed();

    assert_eq!(ids(&found), [["code.desktop", "code-links.desktop"]]);
    assert_eq!(found[0].name, "Code");
}

#[test]
fn a_node_program_is_no_electron_app() {
    let computer = Computer::new();
    let main = computer.write("lib/server/main.js", "");
    computer.write("lib/server/package.json", r#"{ "main": "main.js" }"#);
    let server = computer.program(
        "bin/server",
        &format!("#!/bin/sh\nexec /usr/bin/node {} \"$@\"\n", main.display()),
    );
    computer.entry("server.desktop", "Server", &server, "");

    assert_eq!(computer.installed(), []);
}

#[test]
fn an_app_given_to_a_shared_electron_is_found() {
    let computer = Computer::new();
    computer.write("lib/webcord/main.js", "");
    computer.write("lib/webcord/package.json", r#"{ "main": "main.js" }"#);
    let webcord = computer.program(
        "bin/webcord",
        &format!(
            "#!/bin/sh\nexec electron39 {} \"$@\"\n",
            computer.at("lib/webcord").display()
        ),
    );
    computer.entry("webcord.desktop", "WebCord", &webcord, "");

    assert_eq!(ids(&computer.installed()), [["webcord.desktop"]]);
}

#[test]
fn an_entry_in_the_data_home_is_left_out_as_no_copy_overrides_it() {
    let computer = Computer::new();
    let slack = computer.electron_app("slack");
    computer.entry("slack.desktop", "Slack", &slack, "");
    computer.write(
        "home/applications/slack.desktop",
        &format!(
            "[Desktop Entry]\nType=Application\nName=Mine\nExec={}\n",
            slack.display()
        ),
    );

    assert_eq!(computer.installed(), []);
}

#[test]
fn an_app_known_not_to_run_says_so() {
    let computer = Computer::new();
    let chatgpt = computer.electron_app("openai-codex-electron");
    computer.entry("chatgpt.desktop", "ChatGPT", &chatgpt, "");

    assert!(!computer.installed()[0].can_run);
}

#[test]
fn every_app_found_runs_on_the_engine_but_those_that_cant() {
    let computer = Computer::new();
    let slack = computer.electron_app("slack");
    computer.entry("slack.desktop", "Slack", &slack, "");
    let chatgpt = computer.electron_app("openai-codex-electron");
    computer.entry("chatgpt.desktop", "ChatGPT", &chatgpt, "");

    assert_eq!(
        on_the_engine(&computer.installed(), &config(&[], &[])),
        ["slack.desktop"]
    );
}

#[test]
fn an_excepted_app_keeps_every_entry_on_its_own_electron() {
    let computer = Computer::new();
    let code = computer.electron_app("code");
    computer.entry("code.desktop", "Code", &code, "");
    computer.entry("code-links.desktop", "Code", &code, "NoDisplay=true\n");
    let slack = computer.electron_app("slack");
    computer.entry("slack.desktop", "Slack", &slack, "");

    assert_eq!(
        on_the_engine(&computer.installed(), &config(&[], &["code"])),
        ["slack.desktop"]
    );
}

#[test]
fn a_listed_app_runs_on_the_engine_though_it_cant_or_isnt_found() {
    let computer = Computer::new();
    let chatgpt = computer.electron_app("openai-codex-electron");
    computer.entry("chatgpt.desktop", "ChatGPT", &chatgpt, "");

    assert_eq!(
        on_the_engine(
            &computer.installed(),
            &config(&["chatgpt", "elsewhere.desktop"], &[])
        ),
        ["chatgpt.desktop", "elsewhere.desktop"]
    );
}
