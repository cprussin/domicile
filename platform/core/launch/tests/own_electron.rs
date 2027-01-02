//! What "Use its own browser" writes: the app in the config's
//! `electron.except`, or a temporary change where the file can't be written.

use std::cell::RefCell;
use std::io::{Error, ErrorKind};
use std::path::{Path, PathBuf};

use domicile_control::{Request, Response, SettingsFiles};
use domicile_launch::own_electron::{keep_its_own, own_program};
use domicile_protocol::{ConfigKey, ConfigOverride};

/// A desktop whose config holds `text`, in a file that can or can't be
/// written, and its temporary changes.
struct Desk {
    _root: tempfile::TempDir,
    files: SettingsFiles,
    writable: bool,
    overrides: RefCell<Vec<ConfigOverride>>,
}

impl Desk {
    fn new(name: &str, text: &str, writable: bool) -> Desk {
        let root = tempfile::tempdir().unwrap();
        let config = root.path().join(name);
        let is_json = name.ends_with(".json");
        std::fs::write(&config, if is_json { text } else { "export default {}" }).unwrap();
        let evaluated = root.path().join("evaluated.json");
        std::fs::write(&evaluated, text).unwrap();
        Desk {
            files: SettingsFiles {
                config: Some(config),
                evaluated: (!is_json).then_some(evaluated),
                ..SettingsFiles::default()
            },
            _root: root,
            writable,
            overrides: RefCell::default(),
        }
    }

    fn press(&self, id: &str) {
        keep_its_own(id, &|request| self.answer(request), &|path, text| {
            if self.writable {
                std::fs::write(path, text)
            } else {
                Err(Error::from(ErrorKind::PermissionDenied))
            }
        })
        .unwrap();
    }

    fn answer(&self, request: &Request) -> Result<Response, String> {
        match request {
            Request::SettingsFiles => Ok(Response::SettingsFiles {
                files: self.files.clone(),
            }),
            Request::ConfigOverrides => Ok(self.changes()),
            Request::SetConfigOverride { path, value } => {
                let mut overrides = self.overrides.borrow_mut();
                overrides.retain(|change| change.path != *path);
                overrides.push(ConfigOverride {
                    path: path.clone(),
                    value: value.clone(),
                    written: "null".into(),
                });
                drop(overrides);
                Ok(self.changes())
            }
            other => panic!("asked {other:?}"),
        }
    }

    fn changes(&self) -> Response {
        Response::ConfigOverrides {
            overrides: self.overrides.borrow().clone(),
        }
    }

    fn text(&self) -> String {
        std::fs::read_to_string(self.files.config.as_ref().unwrap()).unwrap()
    }

    /// Each temporary change under `electron`, as its key and value.
    fn temporary(&self) -> Vec<(String, String)> {
        self.overrides
            .borrow()
            .iter()
            .map(|change| match change.path.as_slice() {
                [ConfigKey::Name(electron), ConfigKey::Name(key)] if electron == "electron" => {
                    (key.clone(), change.value.clone())
                }
                other => panic!("changed {other:?}"),
            })
            .collect()
    }
}

fn pair(key: &str, value: &str) -> (String, String) {
    (key.to_string(), value.to_string())
}

#[test]
fn the_app_is_added_to_the_config_which_otherwise_stays_as_written() {
    let desk = Desk::new(
        "domicile.json",
        "{\n  \"theme\": { \"mode\":   \"dark\" },\n  \"browser\": {}\n}\n",
        true,
    );

    desk.press("slack.desktop");

    assert_eq!(
        desk.text(),
        "{\n  \"theme\": { \"mode\":   \"dark\" },\n  \"browser\": {},\n  \
         \"electron\": {\n    \"except\": [\n      \"slack.desktop\"\n    ]\n  }\n}\n"
    );
    assert!(desk.temporary().is_empty());
}

#[test]
fn an_app_the_config_lists_is_taken_off_that_list() {
    let desk = Desk::new(
        "domicile.json",
        r#"{"electron": {"apps": ["slack", "element.desktop"], "except": ["a.desktop"]}}"#,
        true,
    );

    desk.press("slack.desktop");

    let written = domicile_config::Config::parse(&desk.text())
        .unwrap()
        .electron;
    assert_eq!(written.apps, ["element.desktop"]);
    assert_eq!(written.except, ["a.desktop", "slack.desktop"]);
}

#[test]
fn a_config_not_there_yet_is_made() {
    let desk = Desk::new("domicile.json", "", true);
    std::fs::remove_file(desk.files.config.as_ref().unwrap()).unwrap();

    desk.press("slack.desktop");

    let written = domicile_config::Config::parse(&desk.text())
        .unwrap()
        .electron;
    assert_eq!(written.except, ["slack.desktop"]);
}

#[test]
fn a_config_that_cant_be_written_gets_a_temporary_change() {
    let desk = Desk::new(
        "domicile.json",
        r#"{"electron": {"apps": ["slack.desktop"], "except": ["a.desktop"]}}"#,
        false,
    );

    desk.press("slack.desktop");
    desk.press("element.desktop");

    assert_eq!(
        desk.temporary(),
        [
            pair("apps", "[]"),
            pair(
                "except",
                r#"["a.desktop","slack.desktop","element.desktop"]"#
            )
        ]
    );
}

#[test]
fn a_config_that_is_code_gets_a_temporary_change() {
    let desk = Desk::new(
        "domicile.ts",
        r#"{"electron": {"except": ["a.desktop"]}}"#,
        true,
    );

    desk.press("slack.desktop");

    assert_eq!(
        desk.temporary(),
        [pair("except", r#"["a.desktop","slack.desktop"]"#)]
    );
    assert_eq!(desk.text(), "export default {}");
}

#[test]
fn the_apps_own_program_is_past_the_desks_script_for_it() {
    let root = tempfile::tempdir().unwrap();
    let in_dir = |dir: &str, text: &str| -> PathBuf {
        let dir = root.path().join(dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("slack"), text).unwrap();
        dir
    };
    let desks = in_dir(
        "desk",
        "#!/bin/sh\n# X-Domicile-Electron=true\nexec domicile open --electron 'slack.desktop'\n",
    );
    let own = in_dir("usr", "#!/bin/sh\nexec /opt/slack/slack\n");

    assert_eq!(
        own_program("slack", &[desks, own.clone()]),
        Some(own.join("slack"))
    );
    assert_eq!(
        own_program("/opt/slack/slack", &[own]),
        Some(Path::new("/opt/slack/slack").to_path_buf())
    );
}
