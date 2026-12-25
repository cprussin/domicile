//! Tests for `domicile-app-host`, which Domicile's apps spawn.

use std::cell::RefCell;
use std::collections::BTreeMap;
use std::fs;
use std::os::unix::fs::{symlink, MetadataExt as _, PermissionsExt as _};
use std::path::{Path, PathBuf};

use domicile_app_host::assistant::{AssistantAccount, AssistantProvider};
use domicile_app_host::{answer, downloads, edited, replace, takes_long, watched, Host, Rereads};
use domicile_config::{AdBlocking, SystemKeyboard};
use domicile_control::browser_profiles::{
    BrowserProfileList, ListedBrowserProfile, ListedBrowserSite, ProfileExtension,
};
use domicile_control::desk_keys::{AppKey, DeskKeys, ShellKey};
use domicile_control::engine_flags::{EngineFlag, EngineFlags, FlagChoice};
use domicile_control::extensions::{
    ExtensionSettings, InstalledExtension, SiteAccess, SiteAccessMode,
};
use domicile_control::history::{BrowsingData, HistoryItem, HistoryQuery};
use domicile_control::media_devices::{MediaDevice, MediaDevices, MediaKind};
use domicile_control::site_data::SiteData;
use domicile_control::site_permissions::{Permission, Setting, SitePermission, SiteSettings};
use domicile_control::site_privacy::{HiddenElement, SitePrivacy, SitePrivacyChange};
use domicile_control::{ExportTo, Request, Response, SettingsFiles, ShellTrial, TrialState};
use domicile_protocol::{
    DesktopStatus, DisplayHdr, HostMessage, LogLevel, LogLevels, MonitorInfo, ShellCommandHelp,
    Theme,
};
use serde_json::{json, Value};

#[test]
fn reading_gives_each_file_with_whether_it_can_be_written() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 7, "type": "read"})),
        json!({
            "id": 7,
            "type": "files",
            "config": {
                "path": "/home/me/.config/domicile/domicile.json",
                "text": "{\"theme\":{\"mode\":\"dark\"}}",
                "writable": true,
            },
            "evaluated": null,
            "shell": {
                "path": "/nix/store/x-shell.ts",
                "text": "export const Shell = runManganese();",
                "writable": false,
            },
            "options": DECLARED,
            "system_keyboard": null,
        })
    );
}

#[test]
fn the_files_come_with_the_keyboard_a_config_without_one_types_on() {
    let host = Fake {
        system_keyboard: Some(SystemKeyboard {
            xkb_layout: "de".to_string(),
            xkb_variant: String::new(),
            xkb_model: "pc105".to_string(),
            xkb_options: vec!["compose:ralt".to_string()],
        }),
        ..a_host(FILES.clone())
    };
    assert_eq!(
        host.answer(&json!({"id": 7, "type": "read"}))["system_keyboard"],
        json!({
            "xkb_layout": "de",
            "xkb_variant": "",
            "xkb_model": "pc105",
            "xkb_options": ["compose:ralt"],
        })
    );
}

/// A desktop that found no config, so names the one Settings creates.
fn with_no_config_yet() -> SettingsFiles {
    SettingsFiles {
        config: Some(PathBuf::from("/home/new/.config/domicile/domicile.json")),
        evaluated: None,
        shell: None,
        options: None,
    }
}

#[test]
fn a_config_not_created_yet_reads_as_one_with_no_settings() {
    let host = a_host(with_no_config_yet());
    assert_eq!(
        host.answer(&json!({"id": 8, "type": "read"}))["config"],
        json!({
            "path": "/home/new/.config/domicile/domicile.json",
            "text": "{}\n",
            "writable": true,
        })
    );
}

#[test]
fn the_first_write_creates_the_config() {
    let host = a_host(with_no_config_yet());
    let text = r#"{"theme":{"mode":"light"}}"#;
    assert_eq!(
        host.answer(&json!({"id": 9, "type": "write", "file": "config", "text": text})),
        json!({"id": 9, "type": "written"})
    );
    assert_eq!(
        host.written.take(),
        [(
            PathBuf::from("/home/new/.config/domicile/domicile.json"),
            text.to_string()
        )]
    );
}

/// Unlike a JSON config, a module is never created here, so one that is gone
/// is an error.
#[test]
fn a_config_module_that_is_missing_is_refused() {
    let host = a_host(SettingsFiles {
        config: Some(PathBuf::from("/home/new/.config/domicile/domicile.ts")),
        ..with_no_config_yet()
    });
    let answered = host.answer(&json!({"id": 10, "type": "read"}));
    assert_eq!(answered["type"], json!("refused"), "{answered}");
}

#[test]
fn a_shell_that_declares_no_options_has_none_to_read() {
    let host = a_host(SettingsFiles {
        options: Some(PathBuf::from("/nix/store/x-plain/options.json")),
        ..FILES.clone()
    });
    assert_eq!(
        host.answer(&json!({"id": 1, "type": "read"}))["options"],
        Value::Null
    );
}

#[test]
fn a_config_with_options_the_shell_declares_is_written() {
    let host = a_host(FILES.clone());
    let text = r#"{"shell_options":{"clock":{"format":"12h"}}}"#;
    assert_eq!(
        host.answer(&json!({"id": 2, "type": "write", "file": "config", "text": text})),
        json!({"id": 2, "type": "written"})
    );
}

#[test]
fn a_config_with_options_the_shell_refuses_is_not_written() {
    // The shell would drop them and run its defaults; say why here instead.
    let host = a_host(FILES.clone());
    let reply = host.answer(&json!({
        "id": 3,
        "type": "write",
        "file": "config",
        "text": r#"{"shell_options":{"clock":{"format":"13h"},"shape":"round"}}"#,
    }));
    assert_eq!(reply["type"], json!("refused"));
    assert_eq!(
        reply["why"],
        json!(
            r#"the shell would drop these options: clock.format: "13h" is not one of 24h, 12h; shape: no such option"#
        )
    );
    assert!(host.written.take().is_empty());
}

#[test]
fn an_option_the_file_already_had_wrong_does_not_stop_another_change() {
    // A shell that drops an option leaves it in the file. Refusing every
    // write for it would leave the form unable to change anything.
    let host = a_host(SettingsFiles {
        config: Some(PathBuf::from(STALE)),
        ..FILES.clone()
    });
    let text = r#"{"shell_options":{"shape":"round"},"theme":{"mode":"light"}}"#;
    assert_eq!(
        host.answer(&json!({"id": 4, "type": "write", "file": "config", "text": text}))["type"],
        json!("written")
    );
}

#[test]
fn a_module_config_comes_with_the_json_it_evaluated_to() {
    // The form shows a module config's values but cannot write them back
    // into code.
    let host = a_host(SettingsFiles {
        config: Some(PathBuf::from("/home/me/.config/domicile/domicile.ts")),
        evaluated: Some(PathBuf::from("/run/d/config.json")),
        shell: None,
        options: None,
    });
    let reply = host.answer(&json!({"id": 1, "type": "read"}));
    assert_eq!(reply["evaluated"], json!("{\"idle\":{}}"));
    assert_eq!(reply["shell"], Value::Null);
}

/// A login whose module has a mistake starts without it.
#[test]
fn a_module_config_that_did_not_evaluate_comes_without_its_json() {
    let host = a_host(SettingsFiles {
        config: Some(PathBuf::from("/home/me/.config/domicile/domicile.ts")),
        evaluated: Some(PathBuf::from("/run/d/missing.json")),
        shell: None,
        options: None,
    });
    let reply = host.answer(&json!({"id": 1, "type": "read"}));
    assert_eq!(reply["evaluated"], Value::Null);
    assert_eq!(
        reply["config"]["path"],
        json!("/home/me/.config/domicile/domicile.ts")
    );
}

#[test]
fn a_built_shell_is_no_file_to_edit() {
    // Manganese's bundle is 7 MB, and Settings reads the files again on every
    // change.
    let host = a_host(SettingsFiles {
        shell: Some(PathBuf::from(BUILT_SHELL)),
        ..FILES.clone()
    });
    let reply = host.answer(&json!({"id": 1, "type": "read"}));
    assert_eq!(reply["type"], json!("files"));
    assert!(reply["shell"].is_null(), "the whole bundle was sent");
}

#[test]
fn a_config_is_written_where_the_desktop_found_it() {
    let host = a_host(FILES.clone());
    let text = "{\"theme\":{\"mode\":\"light\"}}";
    assert_eq!(
        host.answer(&json!({"id": 2, "type": "write", "file": "config", "text": text})),
        json!({"id": 2, "type": "written"})
    );
    assert_eq!(
        host.written.take(),
        vec![(
            PathBuf::from("/home/me/.config/domicile/domicile.json"),
            text.to_string()
        )]
    );
}

#[test]
fn a_json_config_the_compositor_would_refuse_is_not_written() {
    // The compositor keeps the last good config, so a bad one on disk would
    // be silently ignored. Refuse it here, where the app can say why.
    let host = a_host(FILES.clone());
    let reply = host.answer(&json!({"id": 3, "type": "write", "file": "config", "text": "{\"theme\":{\"mode\":\"system\"}}"}));
    assert_eq!(reply["type"], json!("refused"));
    assert!(
        reply["why"].as_str().unwrap().contains("system"),
        "the refusal did not carry the config's error: {reply}"
    );
    assert!(host.written.take().is_empty());
}

/// A page that read `domicile.json` may write before it hears that a module
/// took its place.
#[test]
fn json_is_not_written_over_a_config_module() {
    let host = a_host(SettingsFiles {
        config: Some(PathBuf::from("/home/me/.config/domicile/domicile.tsx")),
        ..FILES.clone()
    });
    let write = |text: &str| {
        host.answer(&json!({"id": 3, "type": "write", "file": "config", "text": text}))
    };

    let reply = write("{\"theme\":{\"mode\":\"light\"}}");

    assert_eq!(reply["type"], json!("refused"));
    assert!(host.written.take().is_empty());
    assert_eq!(write("export const theme = {};")["type"], json!("written"));
}

#[test]
fn a_file_that_cannot_be_written_is_refused() {
    // Home-manager links the config into the Nix store, which is read-only.
    let host = a_host(FILES.clone());
    let reply = host.answer(&json!({"id": 4, "type": "write", "file": "shell", "text": "x"}));
    assert_eq!(reply["type"], json!("refused"));
    assert!(host.written.take().is_empty());
}

#[test]
fn a_desktop_with_no_shell_file_has_none_to_write() {
    let host = a_host(SettingsFiles::default());
    let reply = host.answer(&json!({"id": 5, "type": "write", "file": "shell", "text": "x"}));
    assert_eq!(reply["type"], json!("refused"));
}

#[test]
fn site_permissions_are_the_desktops() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 6, "type": "site_permissions"})),
        json!({
            "id": 6,
            "type": "site_permissions",
            "defaults": {"camera": "ask"},
            "sites": [{"origin": "https://meet.example", "permission": "camera", "setting": "allow"}],
        })
    );
}

#[test]
fn the_sites_ad_blocking_is_the_desktops() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 6, "type": "site_privacy"})),
        json!({
            "id": 6,
            "type": "site_privacy",
            "sites": [{"profile": "work", "site": "nytimes.com", "block_ads_and_trackers": "off", "protections": {}, "hidden": [{"selector": ".promo", "name": "Newsletter"}]}],
        })
    );
}

#[test]
fn a_sites_ad_blocking_is_set_on_the_desktop() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 8, "type": "set_site_privacy", "change": {"profile": "work", "site": "nytimes.com", "block_ads_and_trackers": null, "show": [".promo"]}})),
        json!({"id": 8, "type": "stored"})
    );
    assert_eq!(
        host.asked.take().last(),
        Some(&Request::SetSitePrivacy {
            change: SitePrivacyChange {
                profile: "work".to_string(),
                site: "nytimes.com".to_string(),
                block_ads_and_trackers: Some(None),
                protections: BTreeMap::new(),
                show: vec![".promo".to_string()],
            }
        })
    );
}

#[test]
fn a_site_permission_is_set_on_the_desktop() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 8, "type": "set_site_permission", "site": {"origin": "https://meet.example", "permission": "camera", "setting": "block"}})),
        json!({"id": 8, "type": "stored"})
    );
    assert_eq!(
        host.asked.take().last(),
        Some(&Request::SetSitePermission {
            site: SitePermission {
                origin: "https://meet.example".to_string(),
                permission: Permission::Camera,
                setting: Setting::Block,
            }
        })
    );
}

#[test]
fn media_devices_are_the_desktops() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 9, "type": "media_devices"})),
        json!({
            "id": 9,
            "type": "media_devices",
            "cameras": [{"id": "/dev/video2", "name": "USB Camera"}],
            "microphones": [],
        })
    );
}

#[test]
fn themes_are_those_installed() {
    let icons = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(icons.path().join("Bibata/cursors")).unwrap();
    // Where the engine draws a cursor theme from, and nothing looks for icons.
    let home = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(home.path().join("Volantes/cursors")).unwrap();
    std::fs::write(
        home.path().join("Volantes/index.theme"),
        "[Icon Theme]\nName=Volantes\nDirectories=16x16/apps\n",
    )
    .unwrap();
    std::fs::create_dir(icons.path().join("Papirus")).unwrap();
    std::fs::write(
        icons.path().join("Papirus/index.theme"),
        "[Icon Theme]\nName=Papirus icons\nDirectories=16x16/apps\n",
    )
    .unwrap();
    let host = Fake {
        icon_dirs: vec![icons.path().to_path_buf()],
        cursor_dirs: vec![icons.path().to_path_buf(), home.path().to_path_buf()],
        ..a_host(FILES.clone())
    };
    assert_eq!(
        host.answer(&json!({"id": 9, "type": "themes"})),
        json!({
            "id": 9,
            "type": "themes",
            "icons": [{"name": "Papirus", "title": "Papirus icons"}],
            "cursors": [
                {"name": "Bibata", "title": "Bibata"},
                {"name": "Volantes", "title": "Volantes"},
            ],
        })
    );
}

#[test]
fn what_a_shell_may_use_is_the_desktops_to_say_and_change() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 20, "type": "shells"})),
        json!({
            "id": 20,
            "type": "shells",
            "shells": [{
                "spec": "github:harbor/shell",
                "name": "Harbor",
                "running": true,
                "bundled": false,
                "permissions": [{"permission": "screen", "allowed": true}],
                "folders": ["/home/ada/Lake"],
            }],
        })
    );
    assert_eq!(
        host.answer(&json!({
            "id": 21,
            "type": "set_shell_permission",
            "change": {"kind": "switch", "shell": "github:harbor/shell", "permission": "screen", "allowed": false},
        })),
        json!({"id": 21, "type": "stored"})
    );
}

#[test]
fn the_monitors_are_the_desktops() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 19, "type": "monitors"})),
        json!({
            "id": 19,
            "type": "monitors",
            "monitors": [{"names": ["drm-1", "DEL DELL U3219Q 2ZLS413"], "hdr": "unsupported", "mode": [1920, 1080]}],
        })
    );
}

#[test]
fn every_shortcut_is_the_desktops() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 25, "type": "desk_keys"})),
        json!({
            "id": 25,
            "type": "desk_keys",
            "shell": [{
                "mode": "default",
                "chord": "Meta+l",
                "action": "send-shell lock",
                "description": "Lock the desktop.",
            }],
            "apps": [{"app": "Zoom", "chord": "Ctrl+Alt+m", "description": "Mute"}],
        })
    );
}

#[test]
fn temporary_changes_to_the_config_are_the_desktops() {
    let host = a_host(FILES.clone());
    let answered = json!({
        "id": 24,
        "type": "config_overrides",
        "overrides": [{"path": ["theme", "mode"], "value": "\"light\"", "written": "\"dark\""}],
    });
    for asked in [
        json!({"id": 24, "type": "config_overrides"}),
        json!({"id": 24, "type": "set_config_override", "path": ["theme", "mode"], "value": "\"light\""}),
        json!({"id": 24, "type": "reset_config_overrides", "paths": [["output"]]}),
    ] {
        assert_eq!(host.answer(&asked), answered, "{asked}");
    }
}

#[test]
fn agents_are_listed_stopped_and_forgotten_on_the_desktop() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 20, "type": "agents"})),
        json!({
            "id": 20,
            "type": "agents",
            "agents": {"connected": [], "remembered": [{"agent": "Codex", "last_used_ms": 9}]},
        })
    );
    assert_eq!(
        host.answer(&json!({"id": 21, "type": "stop_agent", "session": 4})),
        json!({"id": 21, "type": "done"})
    );
    assert_eq!(
        host.answer(&json!({"id": 22, "type": "forget_agent", "agent": "Codex"})),
        json!({"id": 22, "type": "done"})
    );
    assert_eq!(
        host.asked.take()[1..],
        [
            Request::StopAgent { session: 4 },
            Request::ForgetAgent {
                agent: "Codex".to_string()
            }
        ]
    );
}

#[test]
fn try_again_touches_the_retry_file_beside_the_status() {
    let dir = tempfile::tempdir().unwrap();
    let mut host = a_host(FILES.clone());
    host.web_status = Some(dir.path().join("domicile/web-agents.json"));
    assert_eq!(
        host.answer(&json!({"id": 24, "type": "retry_web_agents"})),
        json!({"id": 24, "type": "done"})
    );
    assert!(dir.path().join("domicile/web-agents.retry").exists());
}

#[test]
fn the_assistant_says_who_is_signed_in_until_it_is_signed_out() {
    let host = a_host(FILES.clone());
    let account = || host.answer(&json!({"id": 26, "type": "assistant"}));
    assert_eq!(
        account(),
        json!({"id": 26, "type": "assistant", "account": null, "keys": []})
    );
    host.assistant.replace(Some(AssistantAccount::SignedIn {
        email: Some("you@example.com".to_string()),
    }));
    assert_eq!(
        account()["account"],
        json!({"kind": "signed-in", "email": "you@example.com"})
    );
    assert_eq!(
        host.answer(&json!({"id": 27, "type": "sign_out_assistant"})),
        json!({"id": 27, "type": "done"})
    );
    assert_eq!(account()["account"], json!({"kind": "signed-out"}));
}

#[test]
fn the_assistant_is_given_an_api_key_and_forgets_it() {
    let host = a_host(FILES.clone());
    host.assistant.replace(Some(AssistantAccount::SignedOut));
    let keys = || host.answer(&json!({"id": 28, "type": "assistant"}))["keys"].clone();
    let set = |key: Option<&str>| {
        host.answer(
            &json!({"id": 29, "type": "set_assistant_key", "provider": "claude", "key": key}),
        )
    };
    assert_eq!(set(Some("a key")), json!({"id": 29, "type": "done"}));
    assert_eq!(keys(), json!(["claude"]));
    assert_eq!(set(None), json!({"id": 29, "type": "done"}));
    assert_eq!(keys(), json!([]));
}

#[test]
fn agents_on_the_web_are_read_and_signed_out_from_mcps_files() {
    let dir = tempfile::tempdir().unwrap();
    let mut host = a_host(FILES.clone());
    host.web_status = Some(dir.path().join("web-agents.json"));
    host.signed_in = Some(dir.path().join("signed-in-agents.json"));
    assert_eq!(
        host.answer(&json!({"id": 23, "type": "web_agents"})),
        json!({"id": 23, "type": "web_agents", "status": null, "signed_in": []})
    );

    std::fs::write(
        dir.path().join("web-agents.json"),
        r#"{"address":"https://desk.relay.example/mcp","ready":true,"problem":null}"#,
    )
    .unwrap();
    std::fs::write(
        dir.path().join("signed-in-agents.json"),
        r#"{"clients":[{"id":"c1","name":"Claude","redirect_uris":["https://claude.ai/back"]}],"refresh":[{"hash":"h","client":"c1","used_ms":5}]}"#,
    )
    .unwrap();
    assert_eq!(
        host.answer(&json!({"id": 23, "type": "web_agents"})),
        json!({
            "id": 23,
            "type": "web_agents",
            "status": {"address": "https://desk.relay.example/mcp", "ready": true, "problem": null},
            "signed_in": [{"client": "c1", "name": "Claude (claude.ai)", "last_used_ms": 5}],
        })
    );
    assert_eq!(
        host.answer(&json!({"id": 24, "type": "sign_out_web_agent", "client": "c1"})),
        json!({"id": 24, "type": "done"})
    );
    assert_eq!(
        host.answer(&json!({"id": 25, "type": "web_agents"}))["signed_in"],
        json!([])
    );
    assert_eq!(
        host.asked.take(),
        [Request::ForgetAgent {
            agent: "Claude (claude.ai)".to_string()
        }],
        "signed out, it asks again"
    );
    host.answer(&json!({"id": 26, "type": "sign_out_web_agent", "client": "unknown"}));
    assert_eq!(host.asked.take(), []);
}

#[test]
fn finishing_setup_keeps_the_next_login_from_opening_it() {
    let dir = tempfile::tempdir().unwrap();
    let pending = dir.path().join("setup-pending");
    fs::write(&pending, "").unwrap();
    let mut host = a_host(FILES.clone());
    host.setup_pending = Some(pending.clone());
    let finish = json!({"id": 27, "type": "finish_setup"});
    assert_eq!(host.answer(&finish), json!({"id": 27, "type": "done"}));
    assert!(!pending.exists());
    assert_eq!(
        host.answer(&finish),
        json!({"id": 27, "type": "done"}),
        "run again from Settings"
    );
}

#[test]
fn setup_has_the_shell_fill_the_screen_and_show_its_tour() {
    let host = a_host(FILES.clone());
    let sent = |words: &[&str]| Request::SendShell {
        command: words.iter().map(ToString::to_string).collect(),
        agent: None,
    };
    assert_eq!(
        host.answer(&json!({"id": 1, "type": "tour_offered"})),
        json!({"id": 1, "type": "tour_offered", "offered": true})
    );
    host.asked.take();
    assert_eq!(
        host.answer(&json!({"id": 2, "type": "start_tour"})),
        json!({"id": 2, "type": "done"})
    );
    assert_eq!(host.asked.take(), [sent(&["tour"])]);
    assert_eq!(
        host.answer(&json!({"id": 3, "type": "fill_screen"})),
        json!({"id": 3, "type": "done"})
    );
    assert_eq!(
        host.asked.take(),
        [Request::ShellCommands, sent(&["fullscreen", "toggle"])]
    );
}

#[test]
fn a_shell_with_no_tour_or_fullscreen_is_sent_neither() {
    let host = Fake {
        shell_commands: vec!["tournament", "workspace <name>"],
        ..a_host(FILES.clone())
    };
    assert_eq!(
        host.answer(&json!({"id": 1, "type": "tour_offered"}))["offered"],
        json!(false)
    );
    assert_eq!(
        host.answer(&json!({"id": 2, "type": "fill_screen"})),
        json!({"id": 2, "type": "done"})
    );
    assert_eq!(
        host.asked.take(),
        [Request::ShellCommands, Request::ShellCommands]
    );
}

#[test]
fn a_media_device_is_preferred_on_the_desktop() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 10, "type": "set_media_device", "kind": "camera", "device": "/dev/video2"})),
        json!({"id": 10, "type": "stored"})
    );
    assert_eq!(
        host.asked.take().last(),
        Some(&Request::SetMediaDevice {
            kind: MediaKind::Camera,
            id: "/dev/video2".to_string(),
        })
    );
}

#[test]
fn an_unpacked_extension_is_loaded_from_a_folder_under_home() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 11, "type": "load_unpacked", "directory": "~/src/my-extension"})),
        json!({"id": 11, "type": "loaded_unpacked", "extension": ID})
    );
    assert_eq!(
        host.asked.take().last(),
        Some(&Request::LoadUnpacked {
            directory: PathBuf::from("/home/me/src/my-extension")
        })
    );
}

#[test]
fn a_folder_that_is_not_absolute_is_not_loaded() {
    let host = a_host(FILES.clone());
    let reply =
        host.answer(&json!({"id": 12, "type": "load_unpacked", "directory": "src/my-extension"}));
    assert_eq!(reply["type"], json!("refused"));
    assert!(host.asked.take().is_empty());
}

#[test]
fn an_extension_is_uninstalled_on_the_desktop() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 13, "type": "uninstall_extension", "extension": ID})),
        json!({"id": 13, "type": "uninstalled"})
    );
    assert_eq!(
        host.asked.take().last(),
        Some(&Request::UninstallExtension { id: ID.to_string() })
    );
}

#[test]
fn the_config_s_extensions_are_the_desktop_s() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 14, "type": "config_extensions"})),
        json!({"id": 14, "type": "config_extensions", "ids": [ID]})
    );
}

#[test]
fn every_installed_extension_is_the_desktop_s() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 17, "type": "extensions"})),
        json!({
            "id": 17,
            "type": "extensions",
            "extensions": [{
                "id": ID,
                "name": "Tabs",
                "description": "",
                "version": "1.0",
                "enabled": true,
                "options_url": null,
                "settings": {"file_access": false},
                "icon": "data:image/png;base64,iVBORw==",
                "commands": [],
            }],
        })
    );
}

#[test]
fn an_extension_is_disabled_on_the_desktop() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(
            &json!({"id": 18, "type": "set_extension_enabled", "extension": ID, "enabled": false})
        ),
        json!({"id": 18, "type": "stored"})
    );
    assert_eq!(
        host.asked.take().last(),
        Some(&Request::SetExtensionEnabled {
            id: ID.to_string(),
            enabled: false,
            profile: None,
        })
    );
}

#[test]
fn an_extension_is_switched_in_the_browser_profile_the_app_names() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({
            "id": 31,
            "type": "set_extension_enabled",
            "extension": ID,
            "enabled": true,
            "profile": "work",
        })),
        json!({"id": 31, "type": "stored"})
    );
    assert_eq!(
        host.asked.take().last(),
        Some(&Request::SetExtensionEnabled {
            id: ID.to_string(),
            enabled: true,
            profile: Some("work".to_string()),
        })
    );
}

#[test]
fn the_desks_browser_profiles_are_the_desktop_s() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 32, "type": "browser_profiles"})),
        json!({
            "id": 32,
            "type": "browser_profiles",
            "default_profile": "personal",
            "default_private_profile": "private",
            "profiles": [{
                "id": "work",
                "name": "Work",
                "color": "#3b82f6",
                "private": false,
                "extensions": [{"id": ID, "enabled": false, "locked": false}],
            }],
            "sites": [{"site": "github.com/acme", "profile": "work", "pinned": false}],
        })
    );
}

#[test]
fn a_site_is_pinned_to_a_browser_profile_on_the_desktop() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({
            "id": 33,
            "type": "pin_browser_site",
            "site": "github.com/acme",
            "profile": "work",
        })),
        json!({"id": 33, "type": "stored"})
    );
    assert_eq!(
        host.asked.take().last(),
        Some(&Request::PinBrowserSite {
            site: "github.com/acme".to_string(),
            profile: "work".to_string(),
        })
    );
}

#[test]
fn an_extension_is_configured_on_the_desktop() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({
            "id": 19,
            "type": "configure_extension",
            "extension": ID,
            "settings": {"file_access": true, "site_access": "on_click"},
        })),
        json!({"id": 19, "type": "stored"})
    );
    assert_eq!(
        host.asked.take().last(),
        Some(&Request::ConfigureExtension {
            id: ID.to_string(),
            settings: ExtensionSettings {
                file_access: Some(true),
                site_access: Some(SiteAccess::Mode(SiteAccessMode::OnClick)),
                ..ExtensionSettings::default()
            },
        })
    );
}

#[test]
fn an_address_is_opened_in_a_browser_window_on_the_desktop() {
    // How the app opens an extension's options page.
    let host = a_host(FILES.clone());
    let options = format!("chrome-extension://{ID}/options.html");
    assert_eq!(
        host.answer(&json!({"id": 19, "type": "open_url", "url": options})),
        json!({"id": 19, "type": "opened"})
    );
    assert_eq!(
        host.asked.take().last(),
        Some(&Request::OpenUrl {
            url: options,
            profile: None,
            agent: None,
        })
    );
}

#[test]
fn history_is_searched_on_the_desktop_and_a_row_without_a_favicon_has_null() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({
            "id": 20,
            "type": "history",
            "text": "a",
            "end_time": 1_700_000_000_123.5,
            "max_results": 10,
        })),
        json!({
            "id": 20,
            "type": "history",
            "items": [{"url": "https://a.example/", "title": "A", "favicon": null}],
        })
    );
    assert_eq!(
        host.asked.take().last(),
        Some(&Request::History(HistoryQuery {
            text: "a".to_string(),
            end_time: 1_700_000_000_123.5,
            max_results: 10,
        }))
    );
}

#[test]
fn a_page_s_visits_are_the_desktop_s() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 21, "type": "visits", "url": "https://a.example/"})),
        json!({"id": 21, "type": "visits", "times": [1_700_000_000_123.5]})
    );
}

#[test]
fn visits_are_deleted_on_the_desktop() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 22, "type": "delete_history", "visits": [1_700_000_000_123.5]})),
        json!({"id": 22, "type": "deleted"})
    );
    assert_eq!(
        host.asked.take().last(),
        Some(&Request::DeleteHistory {
            visits: vec![1_700_000_000_123.5]
        })
    );
}

#[test]
fn browsing_data_is_cleared_on_the_desktop_for_the_origins_named() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({
            "id": 23,
            "type": "clear_browsing_data",
            "since": 0,
            "types": ["cookies"],
            "origins": ["https://a.example"],
        })),
        json!({"id": 23, "type": "cleared"})
    );
    assert_eq!(
        host.asked.take().last(),
        Some(&Request::ClearBrowsingData(BrowsingData {
            since: 0.0,
            types: vec!["cookies".to_string()],
            origins: Some(vec!["https://a.example".to_string()]),
        }))
    );
}

#[test]
fn site_data_is_the_desktop_s() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 24, "type": "site_data"})),
        json!({
            "id": 24,
            "type": "site_data",
            "sites": [{"host": "a.example", "bytes": 2048.0, "cookies": 1}],
        })
    );
    assert_eq!(host.asked.take().last(), Some(&Request::SiteData));
}

#[test]
fn a_host_s_site_data_is_cleared_on_the_desktop() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 25, "type": "clear_site_data", "host": "a.example"})),
        json!({"id": 25, "type": "cleared"})
    );
    assert_eq!(
        host.asked.take().last(),
        Some(&Request::ClearSiteData {
            host: "a.example".to_string(),
        })
    );
}

#[test]
fn a_folder_is_chosen_with_the_desktop_s_picker() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 15, "type": "choose_folder"})),
        json!({"id": 15, "type": "folder", "path": "/home/me/src/my-extension"})
    );
    let canceled = Fake {
        chosen: None,
        ..Fake::new(FILES.clone())
    };
    assert_eq!(
        canceled.answer(&json!({"id": 16, "type": "choose_folder"})),
        json!({"id": 16, "type": "folder", "path": null})
    );
}

#[test]
fn a_desktop_that_refused_is_quoted() {
    let host = Fake {
        refuse: true,
        ..Fake::new(FILES.clone())
    };
    assert_eq!(
        host.answer(&json!({"id": 9, "type": "site_permissions"})),
        json!({"id": 9, "type": "refused", "why": "the engine is not answering"})
    );
}

#[test]
fn a_request_the_host_does_not_know_is_refused_with_its_id() {
    let host = a_host(FILES.clone());
    let reply = host.answer(&json!({"id": 10, "type": "reboot"}));
    assert_eq!(reply["id"], json!(10));
    assert_eq!(reply["type"], json!("refused"));
}

#[test]
fn the_host_watches_the_directory_of_each_file_once() {
    // Editors replace a file by renaming over it, which a watch on the file
    // itself would lose.
    assert_eq!(
        watched(&[
            PathBuf::from("/home/me/.config/domicile/domicile.json"),
            PathBuf::from("/home/me/.config/domicile/shell.ts"),
        ]),
        vec![PathBuf::from("/home/me/.config/domicile")]
    );
}

#[test]
fn a_config_that_appears_beside_the_first_may_change_what_is_edited() {
    let edited = edited(&SettingsFiles {
        config: Some(PathBuf::from("/nowhere/domicile.json")),
        ..SettingsFiles::default()
    });
    for name in ["ts", "tsx", "js", "mjs", "json"] {
        let config = PathBuf::from(format!("/nowhere/domicile.{name}"));
        assert!(edited.contains(&config), "{edited:?}");
    }
}

#[test]
fn an_edit_to_a_linked_file_may_change_each_file_it_leads_to() {
    let directory = tempfile::tempdir().unwrap();
    let at = |name: &str| directory.path().canonicalize().unwrap().join(name);
    std::fs::create_dir(at("config")).unwrap();
    std::fs::write(at("real.json"), "{}").unwrap();
    // The second spells its own folder another way.
    symlink("../config/second.json", at("config/domicile.json")).unwrap();
    symlink(at("real.json"), at("config/second.json")).unwrap();
    symlink("loop.ts", at("config/loop.ts")).unwrap();
    assert_eq!(
        edited(&SettingsFiles {
            config: Some(at("config/domicile.json")),
            shell: Some(at("config/loop.ts")),
            ..SettingsFiles::default()
        }),
        vec![
            at("config/domicile.json"),
            at("config/second.json"),
            at("real.json"),
            at("config/domicile.ts"),
            at("config/domicile.tsx"),
            at("config/domicile.js"),
            at("config/domicile.mjs"),
            at("config/loop.ts"),
        ]
    );
}

#[test]
fn a_linked_file_is_replaced_whole_and_its_link_and_mode_kept() {
    let home = tempfile::tempdir().expect("a directory");
    let dotfiles = home.path().join("dotfiles");
    fs::create_dir(&dotfiles).expect("a directory");
    let file = dotfiles.join("domicile.json");
    fs::write(&file, "old").expect("the file is written");
    fs::set_permissions(&file, fs::Permissions::from_mode(0o640)).expect("its mode is set");
    let link = home.path().join("domicile.json");
    symlink(&file, &link).expect("a link");
    let before = fs::metadata(&file).expect("the file").ino();

    replace(&link, "new").expect("it is replaced");

    assert_eq!(fs::read_link(&link).expect("still a link"), file);
    assert_eq!(fs::read_to_string(&file).expect("the file"), "new");
    let after = fs::metadata(&file).expect("the file");
    assert_eq!(after.permissions().mode() & 0o777, 0o640);
    // A new inode: the old text was whole until the new text was.
    assert_ne!(after.ino(), before);
    assert_eq!(
        fs::read_dir(&dotfiles).expect("the directory").count(),
        1,
        "nothing is left beside it"
    );
}

#[test]
fn a_missing_file_is_created_for_this_user_alone() {
    let home = tempfile::tempdir().expect("a directory");
    let file = home.path().join("domicile.json");

    replace(&file, "new").expect("it is created");

    assert_eq!(fs::read_to_string(&file).expect("the file"), "new");
    let mode = fs::metadata(&file).expect("the file").permissions().mode();
    assert_eq!(mode & 0o777, 0o600);
    assert_eq!(
        fs::read_dir(home.path()).expect("the directory").count(),
        1,
        "nothing is left beside it"
    );
}

#[test]
fn a_missing_file_a_link_leads_to_is_created_and_the_link_kept() {
    let home = tempfile::tempdir().expect("a directory");
    fs::create_dir(home.path().join("dotfiles")).expect("a directory");
    let link = home.path().join("domicile.json");
    symlink("dotfiles/domicile.json", &link).expect("a link");

    replace(&link, "new").expect("it is created");

    assert_eq!(
        fs::read_link(&link).expect("still a link"),
        Path::new("dotfiles/domicile.json")
    );
    assert_eq!(
        fs::read_to_string(home.path().join("dotfiles/domicile.json")).expect("the file"),
        "new"
    );
}

#[test]
fn a_file_in_a_directory_that_takes_no_new_file_is_still_written() {
    let home = tempfile::tempdir().expect("a directory");
    let file = home.path().join("domicile.json");
    fs::write(&file, "old").expect("the file is written");
    // Root may write there all the same, and replaces the file.
    fs::set_permissions(home.path(), fs::Permissions::from_mode(0o555)).expect("its mode is set");

    let written = replace(&file, "new");

    fs::set_permissions(home.path(), fs::Permissions::from_mode(0o755)).expect("its mode is set");
    written.expect("it is written");
    assert_eq!(fs::read_to_string(&file).expect("the file"), "new");
}

#[test]
fn the_app_reads_again_once_the_desk_unlocks() {
    // What it asks while the desk is locked is dropped.
    let mut rereads = Rereads::default();
    let told = [false, false, true, true, false, false].map(|locked| rereads.on(&status(locked)));
    assert_eq!(told, [false, false, false, false, true, false]);
}

#[test]
fn the_app_reads_again_when_temporary_changes_change_after_the_first() {
    // The first are the changes as they stand, which the app asks for itself.
    let mut rereads = Rereads::default();
    let told = [status(false), overrides(), status(false), overrides()]
        .map(|message| rereads.on(&message));
    assert_eq!(told, [false, false, false, true]);
}

#[test]
fn the_app_reads_again_when_the_displays_change_after_the_first() {
    let displays = || HostMessage::DisplayList { displays: vec![] };
    let mut rereads = Rereads::default();
    let told =
        [overrides(), displays(), status(false), displays()].map(|message| rereads.on(&message));
    assert_eq!(told, [false, false, false, true]);
}

#[test]
fn the_app_reads_again_each_time_the_desktop_has_taken_the_config_up() {
    // The first is the count as it stands, which the app has read since.
    let mut rereads = Rereads::default();
    let told = [4, 5, 6].map(|times| rereads.on(&HostMessage::ConfigTakenUp { times }));
    assert_eq!(told, [false, true, true]);
}

fn overrides() -> HostMessage {
    HostMessage::ConfigOverrides {
        overrides: vec![],
        refused: None,
    }
}

fn status(locked: bool) -> HostMessage {
    HostMessage::Status(DesktopStatus {
        theme: Theme::Dark,
        locked,
        keymap: None,
        screens_off: false,
        held_awake_by: vec![],
        capturing: vec![],
    })
}

/// An extension id.
const ID: &str = "abcdefghijklmnopabcdefghijklmnop";
const ICON: &str = "/home/me/.config/domicile/Extensions/tabs/icon128.png";

static FILES: std::sync::LazyLock<SettingsFiles> = std::sync::LazyLock::new(|| SettingsFiles {
    config: Some(PathBuf::from("/home/me/.config/domicile/domicile.json")),
    evaluated: None,
    shell: Some(PathBuf::from("/nix/store/x-shell.ts")),
    options: Some(PathBuf::from("/nix/store/x-manganese/options.json")),
});

/// What `FILES`' shell declares.
const DECLARED: &str = r#"{"clock":{"kind":"group","options":{"format":{"kind":"choice","label":"Clock format","choices":["24h","12h"],"default":"24h"}}}}"#;

/// A bundled shell, larger than anyone writes by hand.
const BUILT_SHELL: &str = "/nix/store/x-manganese/shell.js";

/// A writable config holding an option `DECLARED` does not have.
const STALE: &str = "/home/me/stale/domicile.json";

/// A desktop and a file system in memory.
struct Fake {
    files: SettingsFiles,
    /// What the folder picker returns.
    chosen: Option<PathBuf>,
    refuse: bool,
    asked: RefCell<Vec<Request>>,
    written: RefCell<Vec<(PathBuf, String)>>,
    web_status: Option<PathBuf>,
    signed_in: Option<PathBuf>,
    setup_pending: Option<PathBuf>,
    /// The commands the shell runs.
    shell_commands: Vec<&'static str>,
    assistant: RefCell<Option<AssistantAccount>>,
    assistant_keys: RefCell<Vec<AssistantProvider>>,
    downloads: Option<PathBuf>,
    icon_dirs: Vec<PathBuf>,
    system_keyboard: Option<SystemKeyboard>,
    cursor_dirs: Vec<PathBuf>,
    opened: RefCell<Vec<PathBuf>>,
    /// Where the desktops the assistant wrote are.
    desktops: Option<PathBuf>,
    /// Each shell `domicile try-shell` was run with.
    tried: RefCell<Vec<String>>,
    /// Why `domicile try-shell` fails, if it does.
    broken: Option<String>,
}

fn a_host(files: SettingsFiles) -> Fake {
    Fake::new(files)
}

impl Fake {
    fn new(files: SettingsFiles) -> Self {
        Self {
            files,
            chosen: Some(PathBuf::from("/home/me/src/my-extension")),
            refuse: false,
            asked: RefCell::new(Vec::new()),
            written: RefCell::new(Vec::new()),
            web_status: None,
            signed_in: None,
            assistant: RefCell::new(None),
            assistant_keys: RefCell::default(),
            setup_pending: None,
            shell_commands: vec!["tour", "fullscreen toggle [global]"],
            downloads: None,
            icon_dirs: Vec::new(),
            system_keyboard: None,
            cursor_dirs: Vec::new(),
            opened: RefCell::new(Vec::new()),
            desktops: None,
            tried: RefCell::new(Vec::new()),
            broken: None,
        }
    }

    /// Answers `message` with this fake as the host.
    fn answer(&self, message: &Value) -> Value {
        answer(
            message,
            &Host {
                ask: &|request| {
                    self.asked.borrow_mut().push(request.clone());
                    if self.refuse {
                        return Ok(Response::Refused {
                            why: "the engine is not answering".to_string(),
                        });
                    }
                    Ok(match request {
                        Request::SettingsFiles => Response::SettingsFiles {
                            files: self.files.clone(),
                        },
                        Request::SitePermissions => Response::SitePermissions(SiteSettings {
                            defaults: BTreeMap::from([(Permission::Camera, Setting::Ask)]),
                            sites: vec![SitePermission {
                                origin: "https://meet.example".to_string(),
                                permission: Permission::Camera,
                                setting: Setting::Allow,
                            }],
                        }),
                        Request::SetSitePermission { .. } => Response::Stored,
                        Request::SitePrivacy => Response::SitePrivacy {
                            sites: vec![SitePrivacy {
                                profile: "work".to_string(),
                                site: "nytimes.com".to_string(),
                                block_ads_and_trackers: Some(AdBlocking::Off),
                                protections: BTreeMap::new(),
                                hidden: vec![HiddenElement {
                                    selector: ".promo".to_string(),
                                    name: "Newsletter".to_string(),
                                }],
                            }],
                        },
                        Request::SetSitePrivacy { .. } => Response::Stored,
                        Request::LogLevels | Request::ResetLogLevels => Response::LogLevels {
                            levels: LogLevels::default(),
                        },
                        Request::SetLogLevel { level, .. } => Response::LogLevels {
                            levels: LogLevels {
                                all: Some(*level),
                                ..LogLevels::default()
                            },
                        },
                        Request::ExportLogs {
                            to: ExportTo::Folder(folder),
                            ..
                        } => Response::ExportedLogs {
                            file: folder.join("domicile-logs-2026-11-27-091203.txt"),
                            unhidden: None,
                        },
                        Request::MediaDevices => Response::MediaDevices(MediaDevices {
                            cameras: vec![MediaDevice {
                                id: "/dev/video2".to_string(),
                                name: "USB Camera".to_string(),
                            }],
                            microphones: vec![],
                        }),
                        Request::SetMediaDevice { .. } => Response::Stored,
                        Request::LoadUnpacked { .. } => {
                            Response::LoadedUnpacked { id: ID.to_string() }
                        }
                        Request::UninstallExtension { .. } => Response::Uninstalled,
                        Request::ConfigExtensions => Response::ConfigExtensions {
                            ids: vec![ID.to_string()],
                        },
                        Request::Extensions => Response::Extensions {
                            extensions: vec![InstalledExtension {
                                id: ID.to_string(),
                                name: "Tabs".to_string(),
                                description: String::new(),
                                version: "1.0".to_string(),
                                enabled: true,
                                options_url: None,
                                settings: ExtensionSettings {
                                    file_access: Some(false),
                                    ..ExtensionSettings::default()
                                },
                                icon_path: Some(ICON.to_string()),
                                commands: vec![],
                            }],
                        },
                        Request::SetExtensionEnabled { .. } => Response::Stored,
                        Request::BrowserProfiles => Response::BrowserProfiles(BrowserProfileList {
                            default_profile: "personal".to_string(),
                            default_private_profile: "private".to_string(),
                            profiles: vec![ListedBrowserProfile {
                                id: "work".to_string(),
                                name: "Work".to_string(),
                                color: "#3b82f6".to_string(),
                                private: false,
                                extensions: vec![ProfileExtension {
                                    id: ID.to_string(),
                                    enabled: false,
                                    locked: false,
                                }],
                            }],
                            sites: vec![ListedBrowserSite {
                                site: "github.com/acme".to_string(),
                                profile: "work".to_string(),
                                pinned: false,
                            }],
                        }),
                        Request::PinBrowserSite { .. } => Response::Stored,
                        Request::ConfigureExtension { .. } => Response::Stored,
                        Request::OpenUrl { .. } => Response::Opened,
                        Request::History(_) => Response::History {
                            items: vec![HistoryItem {
                                url: "https://a.example/".to_string(),
                                title: "A".to_string(),
                                favicon: None,
                            }],
                        },
                        Request::Visits { .. } => Response::Visits {
                            times: vec![1_700_000_000_123.5],
                        },
                        Request::DeleteHistory { .. } => Response::Deleted,
                        Request::ClearBrowsingData(_) => Response::Cleared,
                        Request::SiteData => Response::SiteData {
                            sites: vec![SiteData {
                                host: "a.example".to_string(),
                                bytes: 2048.0,
                                cookies: 1,
                            }],
                        },
                        Request::ClearSiteData { .. } => Response::Cleared,
                        Request::EngineFlags => Response::EngineFlags(EngineFlags {
                            flags: vec![a_flag()],
                            left_out: false,
                        }),
                        Request::SetEngineFlag(_) | Request::ResetEngineFlags => Response::Stored,
                        Request::RestartEngine => Response::Done,
                        Request::ShellCommands => Response::ShellCommands {
                            commands: self
                                .shell_commands
                                .iter()
                                .map(|usage| ShellCommandHelp {
                                    usage: (*usage).to_string(),
                                    description: String::new(),
                                    window: false,
                                    agent: false,
                                })
                                .collect(),
                        },
                        Request::SendShell { .. } => Response::Sent { output: None },
                        Request::Monitors => Response::Monitors {
                            monitors: vec![MonitorInfo {
                                names: vec![
                                    "drm-1".to_string(),
                                    "DEL DELL U3219Q 2ZLS413".to_string(),
                                ],
                                hdr: DisplayHdr::Unsupported,
                                mode: [1920, 1080],
                            }],
                        },
                        Request::DeskKeys => Response::DeskKeys(DeskKeys {
                            shell: vec![ShellKey {
                                mode: "default".to_string(),
                                chord: "Meta+l".to_string(),
                                action: "send-shell lock".to_string(),
                                description: Some("Lock the desktop.".to_string()),
                            }],
                            apps: vec![AppKey {
                                app: "Zoom".to_string(),
                                chord: "Ctrl+Alt+m".to_string(),
                                description: "Mute".to_string(),
                            }],
                        }),
                        Request::Shells => Response::Shells {
                            shells: vec![domicile_protocol::KnownShell {
                                spec: "github:harbor/shell".to_string(),
                                name: Some("Harbor".to_string()),
                                running: true,
                                bundled: false,
                                permissions: vec![domicile_protocol::PermissionSwitch {
                                    permission: domicile_protocol::Permission::Screen,
                                    site: None,
                                    allowed: true,
                                }],
                                folders: vec!["/home/ada/Lake".to_string()],
                            }],
                        },
                        Request::SetShellPermission { .. } => Response::Stored,
                        Request::Agents => Response::Agents {
                            agents: domicile_protocol::KnownAgents {
                                connected: vec![],
                                remembered: vec![domicile_protocol::RememberedAgent {
                                    agent: "Codex".to_string(),
                                    last_used_ms: 9,
                                }],
                            },
                        },
                        Request::StopAgent { .. } | Request::ForgetAgent { .. } => Response::Done,
                        Request::ConfigOverrides
                        | Request::SetConfigOverride { .. }
                        | Request::ResetConfigOverrides { .. } => Response::ConfigOverrides {
                            overrides: vec![domicile_protocol::ConfigOverride {
                                path: vec![
                                    domicile_protocol::ConfigKey::Name("theme".to_string()),
                                    domicile_protocol::ConfigKey::Name("mode".to_string()),
                                ],
                                value: "\"light\"".to_string(),
                                written: "\"dark\"".to_string(),
                            }],
                        },
                        Request::ShellTrial | Request::KeepShell | Request::LeaveShell => {
                            Response::ShellTrial(ShellTrial {
                                state: match request {
                                    Request::KeepShell => TrialState::Kept,
                                    Request::LeaveShell => TrialState::Configured,
                                    _ => TrialState::Trying,
                                },
                                shell: "harbor-shell".to_string(),
                                back_to: Some("manganese".to_string()),
                            })
                        }
                        other => panic!("the host never asks {other:?}"),
                    })
                },
                read: &|path| match path.to_str() {
                    Some("/home/me/.config/domicile/domicile.json") => {
                        Ok("{\"theme\":{\"mode\":\"dark\"}}".to_string())
                    }
                    Some("/home/me/.config/domicile/domicile.ts") => {
                        Ok("export const idle = {};".to_string())
                    }
                    Some("/run/d/config.json") => Ok("{\"idle\":{}}".to_string()),
                    Some("/nix/store/x-manganese/options.json") => Ok(DECLARED.to_string()),
                    Some(STALE) => Ok(r#"{"shell_options":{"shape":"round"}}"#.to_string()),
                    Some(BUILT_SHELL) => Ok("x".repeat(2 * 1024 * 1024)),
                    Some("/nix/store/x-shell.ts") => {
                        Ok("export const Shell = runManganese();".to_string())
                    }
                    _ => Err(std::io::Error::from(std::io::ErrorKind::NotFound)),
                },
                read_bytes: &|path| match path.to_str() {
                    Some(ICON) => Ok(vec![0x89, b'P', b'N', b'G']),
                    _ => std::fs::read(path),
                },
                home: Some(Path::new("/home/me")),
                choose_folder: &|| Ok(self.chosen.clone()),
                writable: &|path: &Path| !path.starts_with("/nix/store"),
                write: &|path, text| {
                    self.written
                        .borrow_mut()
                        .push((path.to_path_buf(), text.to_string()));
                    Ok(())
                },
                web_status: self.web_status.as_deref(),
                signed_in: self.signed_in.as_deref(),
                setup_pending: self.setup_pending.as_deref(),
                clock: &|| 10,
                assistant_account: &|| Ok(self.assistant.borrow().clone()),
                assistant_keys: &|| Ok(self.assistant_keys.borrow().clone()),
                set_assistant_key: &|provider, key| {
                    let mut keys = self.assistant_keys.borrow_mut();
                    keys.retain(|kept| *kept != provider);
                    keys.extend(key.map(|_| provider));
                    Ok(())
                },
                sign_out_assistant: &|| {
                    self.assistant.replace(Some(AssistantAccount::SignedOut));
                    Ok(())
                },
                downloads: self.downloads.as_deref(),
                icon_dirs: &self.icon_dirs,
                system_keyboard: &|| self.system_keyboard.clone(),
                cursor_dirs: &self.cursor_dirs,
                open: &|folder| {
                    self.opened.borrow_mut().push(folder.to_path_buf());
                    Ok(())
                },
                try_shell: &|shell| {
                    self.tried.borrow_mut().push(shell.to_string());
                    self.broken.clone().map_or(Ok(()), Err)
                },
                desktops: self.desktops.as_deref(),
                imports: None,
                now: &|| panic!("only an import asks the time"),
                tell: &|_| panic!("only an import tells the app of an event"),
            },
        )
    }
}

#[test]
fn detailed_logging_is_everything_at_debug_until_turned_off() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 25, "type": "detailed_logging"})),
        json!({"id": 25, "type": "detailed_logging", "on": false})
    );
    assert_eq!(
        host.answer(&json!({"id": 26, "type": "set_detailed_logging", "on": true})),
        json!({"id": 26, "type": "detailed_logging", "on": true})
    );
    assert_eq!(
        host.answer(&json!({"id": 27, "type": "set_detailed_logging", "on": false})),
        json!({"id": 27, "type": "detailed_logging", "on": false})
    );
    assert_eq!(
        host.asked.take(),
        [
            Request::LogLevels,
            Request::SetLogLevel {
                level: LogLevel::Debug,
                subsystems: Vec::new()
            },
            Request::ResetLogLevels,
        ]
    );
}

#[test]
fn a_shell_is_tried_and_left() {
    let host = a_host(FILES.clone());
    let trial = |id: u32, state: &str| {
        json!({
            "id": id,
            "type": "shell_trial",
            "state": state,
            "shell": "harbor-shell",
            "back_to": "manganese",
        })
    };
    assert_eq!(
        host.answer(&json!({
            "id": 30,
            "type": "try_shell",
            "package": "@harbor/shell",
            "version": "2.4.0",
        })),
        trial(30, "trying")
    );
    assert_eq!(host.tried.take(), ["@harbor/shell@2.4.0"]);
    assert_eq!(
        host.answer(&json!({"id": 32, "type": "leave_shell"})),
        trial(32, "configured")
    );
    assert_eq!(
        host.answer(&json!({"id": 33, "type": "shell_trial"})),
        trial(33, "trying")
    );
}

#[test]
fn manganese_takes_over_from_any_shell_and_stays() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 36, "type": "use_manganese"}))["state"],
        "kept"
    );
    assert_eq!(host.tried.take(), ["@domicile-desktop/manganese"]);
    assert_eq!(host.asked.take(), [Request::KeepShell]);
}

/// Each may build a shell, and wait for the user to agree to it.
#[test]
fn changing_what_the_keyring_keeps_takes_long() {
    for request in [
        json!({"id": 1, "type": "sign_out_assistant"}),
        json!({"id": 2, "type": "set_assistant_key", "provider": "claude", "key": "k"}),
    ] {
        assert!(takes_long(&request), "{request}");
    }
}

#[test]
fn switching_shells_takes_long() {
    for request in [
        json!({"id": 1, "type": "try_shell", "package": "harbor-shell", "version": "2.4.0"}),
        json!({"id": 2, "type": "try_made_desktop", "name": "rainy-library"}),
        json!({"id": 3, "type": "leave_shell"}),
        json!({"id": 4, "type": "use_manganese"}),
    ] {
        assert!(takes_long(&request), "{request}");
    }
    assert!(!takes_long(&json!({"id": 5, "type": "shell_trial"})));
}

#[test]
fn a_shell_that_does_not_run_says_why() {
    let mut host = a_host(FILES.clone());
    host.broken = Some("harbor-shell has no entry".to_string());
    assert_eq!(
        host.answer(&json!({
            "id": 34,
            "type": "try_shell",
            "package": "harbor-shell",
            "version": "2.4.0",
        })),
        json!({"id": 34, "type": "refused", "why": "harbor-shell has no entry"})
    );
    assert!(host.asked.take().is_empty());
}

#[test]
fn only_a_package_at_a_version_can_be_tried() {
    // An app names a listed package, never a file or an option.
    let host = a_host(FILES.clone());
    for (package, version) in [
        ("--help", "2.4.0"),
        ("/home/me/shell.ts", "2.4.0"),
        ("../shell", "2.4.0"),
        ("@harbor/shell/evil", "2.4.0"),
        ("", "2.4.0"),
        ("harbor-shell", "latest"),
        ("harbor-shell", "file:/home/me"),
        ("harbor-shell", ""),
    ] {
        let reply = host.answer(&json!({
            "id": 35,
            "type": "try_shell",
            "package": package,
            "version": version,
        }));
        assert_eq!(reply["type"], "refused", "{package}@{version}: {reply}");
    }
    assert!(host.tried.take().is_empty());
}

#[test]
fn desktops_the_assistant_wrote_are_listed_tried_and_opened() {
    let dir = tempfile::tempdir().unwrap();
    for name in ["rainy-library", "harbor"] {
        std::fs::create_dir(dir.path().join(name)).unwrap();
        std::fs::write(dir.path().join(name).join("package.json"), "{}").unwrap();
    }
    std::fs::write(dir.path().join("harbor/picture.png"), "png").unwrap();
    std::fs::create_dir(dir.path().join("not-one")).unwrap();
    let mut host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 36, "type": "made_desktops"})),
        json!({"id": 36, "type": "made_desktops", "desktops": []})
    );

    host.desktops = Some(dir.path().to_path_buf());
    assert_eq!(
        host.answer(&json!({"id": 37, "type": "made_desktops"})),
        json!({"id": 37, "type": "made_desktops", "desktops": [
            {"name": "harbor", "picture": "data:image/png;base64,cG5n"},
            {"name": "rainy-library", "picture": null},
        ]})
    );
    let reply = host.answer(&json!({"id": 38, "type": "try_made_desktop", "name": "harbor"}));
    assert_eq!(reply["type"], "shell_trial");
    let entry = dir.path().join("harbor/src/index.tsx");
    assert_eq!(host.tried.take(), [entry.to_str().unwrap()]);
    host.answer(&json!({"id": 39, "type": "open_made_desktop", "name": "harbor"}));
    assert_eq!(host.opened.take(), [dir.path().join("harbor")]);

    for name in ["../harbor", "", "not-one", "/etc", "harbor/src"] {
        for ask in ["try_made_desktop", "open_made_desktop"] {
            let reply = host.answer(&json!({"id": 40, "type": ask, "name": name}));
            assert_eq!(reply["type"], "refused", "{ask} {name:?}: {reply}");
        }
    }
    assert!(host.tried.take().is_empty());
    assert!(host.opened.take().is_empty());
}

#[test]
fn save_logs_exports_them_to_downloads() {
    let dir = tempfile::tempdir().unwrap();
    let downloads = dir.path().join("Downloads");
    let mut host = a_host(FILES.clone());
    host.downloads = Some(downloads.clone());
    let reply = host.answer(&json!({"id": 28, "type": "export_logs", "redact": true}));
    assert_eq!(reply["type"], "exported_logs", "{reply}");
    assert!(downloads.is_dir(), "Downloads is made if missing");
    assert_eq!(
        host.asked.take(),
        [Request::ExportLogs {
            to: ExportTo::Folder(downloads.clone()),
            redact: true,
        }],
        "the desktop names the file"
    );
    assert_eq!(
        reply["path"],
        json!(downloads.join("domicile-logs-2026-11-27-091203.txt"))
    );
    assert_eq!(
        host.answer(&json!({"id": 29, "type": "open_downloads"})),
        json!({"id": 29, "type": "opened"})
    );
    assert_eq!(host.opened.take(), [downloads]);
}

#[test]
fn the_downloads_folder_is_the_one_xdg_names() {
    let home = Path::new("/home/me");
    let none = |_: &str| None;
    assert_eq!(
        downloads(&none, None, Some(home)),
        Some(PathBuf::from("/home/me/Downloads"))
    );
    assert_eq!(
        downloads(
            &none,
            Some("# comment\nXDG_DOWNLOAD_DIR=\"$HOME/Hämtningar\"\n"),
            Some(home)
        ),
        Some(PathBuf::from("/home/me/Hämtningar"))
    );
    let set = |name: &str| (name == "XDG_DOWNLOAD_DIR").then(|| "/data/dl".to_string());
    assert_eq!(
        downloads(&set, None, Some(home)),
        Some(PathBuf::from("/data/dl"))
    );
    assert_eq!(downloads(&none, None, None), None);
}

/// A flag set to a value other than the one the engine started with.
fn a_flag() -> EngineFlag {
    EngineFlag {
        id: "overlay-scrollbars".to_string(),
        name: "Overlay Scrollbars".to_string(),
        description: "Scrollbars over the page.".to_string(),
        options: vec!["Default".to_string(), "Enabled".to_string()],
        chosen: 1,
        running: 0,
        on: Some(false),
        text: None,
        running_text: None,
        unavailable: None,
    }
}

#[test]
fn the_engine_s_flags_are_listed_set_and_reset_and_the_engine_restarted() {
    let host = a_host(FILES.clone());
    assert_eq!(
        host.answer(&json!({"id": 1, "type": "engine_flags"})),
        json!({
            "id": 1,
            "type": "engine_flags",
            "left_out": false,
            "flags": [{
                "id": "overlay-scrollbars",
                "name": "Overlay Scrollbars",
                "description": "Scrollbars over the page.",
                "options": ["Default", "Enabled"],
                "chosen": 1,
                "running": 0,
                "on": false,
            }],
        })
    );
    assert_eq!(
        host.answer(
            &json!({"id": 2, "type": "set_engine_flag", "flag": "overlay-scrollbars", "option": 1})
        ),
        json!({"id": 2, "type": "stored"})
    );
    assert_eq!(
        host.answer(&json!({"id": 3, "type": "reset_engine_flags"})),
        json!({"id": 3, "type": "stored"})
    );
    assert_eq!(
        host.answer(&json!({"id": 4, "type": "restart_engine"})),
        json!({"id": 4, "type": "done"})
    );
    let asked = host.asked.take();
    assert_eq!(
        asked[asked.len() - 4..],
        [
            Request::EngineFlags,
            Request::SetEngineFlag(FlagChoice {
                flag: "overlay-scrollbars".to_string(),
                option: 1,
                text: None,
            }),
            Request::ResetEngineFlags,
            Request::RestartEngine,
        ]
    );
}
