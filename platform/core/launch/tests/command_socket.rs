//! Tests for sending commands over the engine command socket.

use std::collections::BTreeMap;
use std::io::{BufRead as _, BufReader, Write as _};
use std::os::unix::net::UnixListener;
use std::path::{Path, PathBuf};
use std::time::Duration;

use domicile_config::AdBlocking;
use domicile_control::browser_profiles::{
    BrowserProfileList, ListedBrowserProfile, ListedBrowserSite, ProfileExtension,
};
use domicile_control::engine_flags::{EngineFlag, EngineFlags, FlagChoice};
use domicile_control::extensions::{ExtensionSettings, InstalledExtension};
use domicile_control::history::{BrowsingData, HistoryItem, HistoryQuery, ImportedVisit};
use domicile_control::media_devices::{MediaDevice, MediaDevices, MediaKind};
use domicile_control::site_data::SiteData;
use domicile_control::site_permissions::{Permission, Setting, SitePermission, SiteSettings};
use domicile_control::site_privacy::{SitePrivacy, SiteProtection};
use domicile_control::{TrialAsk, TrialChanges};
use domicile_launch::command::{
    browser_profiles_line, browser_windows_line, clear_browsing_data_line, clear_site_data_line,
    config_extensions_line, configure_extension_line, delete_history_line, devtools_line,
    disable_while_typing_line, engine_flags_line, extensions_line, history_line,
    import_visits_line, load_shell_line, load_unpacked_line, media_devices_line,
    open_devtools_line, open_url_line, pin_browser_site_line, private_areas_line,
    remove_imported_visits_line, reset_engine_flags_line, set_engine_flag_line,
    set_extension_enabled_line, set_log_levels_line, set_media_device_line,
    set_site_permission_line, site_data_line, site_permissions_line, site_privacy_line,
    uninstall_extension_line, visits_line, BrowserWindowLayout, PrivateArea, TrialCard,
};
use domicile_launch::command_socket::{
    browser_profiles, browser_windows, clear_browsing_data, clear_site_data, config_extensions,
    configure_extension, delete_history, devtools, disable_while_typing, engine_flags, extensions,
    hide_trial_card, history, import_visits, load_shell, load_unpacked, media_devices,
    open_devtools, open_url, pin_browser_site, private_areas, remove_imported_visits,
    reset_engine_flags, set_engine_flag, set_extension_enabled, set_log_levels, set_media_device,
    set_site_permission, show_trial_card, site_data, site_permissions, site_privacy,
    uninstall_extension, visits, CardPick, CommandError,
};
use domicile_launch::shell_path::{Shell, ShellFiles};
use domicile_protocol::ShellPackage;

/// Reply timeout: long enough for a loaded machine, short enough for a fast
/// suite.
const BRIEFLY: Duration = Duration::from_millis(200);

#[test]
fn the_engine_is_sent_the_shell_and_says_it_is_serving_it() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"loaded\"}\n"));

    load_shell(&path, &other(), BRIEFLY).expect("the engine loaded it");

    // The bytes on the socket match the line `command.rs` checks.
    assert_eq!(
        heard.join().expect("the engine was listening"),
        load_shell_line(&other(),)
    );
}

#[test]
fn the_engine_is_sent_the_address_and_says_it_opened_it() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"opened\",\"window\":\"7\"}\n"));

    let window =
        open_url(&path, "https://example.com/", None, None, BRIEFLY).expect("the engine opened it");

    assert_eq!(
        heard.join().expect("the engine was listening"),
        open_url_line("https://example.com/", None, None)
    );
    assert_eq!(window, Some("7".to_string()));
}

#[test]
fn the_engine_is_asked_where_private_pages_are_drawn() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some(
            "{\"type\":\"private_areas\",\"areas\":[{\"x\":10,\"y\":-4,\"width\":800,\"height\":600}]}\n",
        ),
    );

    let areas = private_areas(&path, BRIEFLY).expect("the engine said");

    assert_eq!(
        heard.join().expect("the engine was listening"),
        private_areas_line()
    );
    assert_eq!(
        areas,
        vec![PrivateArea {
            x: 10,
            y: -4,
            width: 800,
            height: 600,
        }]
    );
}

#[test]
fn the_engine_is_asked_for_each_browser_windows_focus_size_and_process() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some(
            "{\"type\":\"browser_windows\",\"windows\":[{\"id\":\"3\",\"focused\":true,\"width\":1280,\"height\":720,\"pid\":4242},{\"id\":\"7\",\"focused\":false}]}\n",
        ),
    );

    let windows = browser_windows(&path, BRIEFLY).expect("the engine listed them");

    assert_eq!(
        heard.join().expect("the engine was listening"),
        browser_windows_line()
    );
    assert_eq!(
        windows,
        vec![
            BrowserWindowLayout {
                id: "3".to_string(),
                focused: true,
                width: Some(1280),
                height: Some(720),
                pid: Some(4242),
            },
            BrowserWindowLayout {
                id: "7".to_string(),
                focused: false,
                width: None,
                height: None,
                pid: None,
            },
        ]
    );
}

#[test]
fn why_a_shell_did_not_run_names_its_authors_line() {
    let (scratch, path) = scratch();
    let root = scratch.path().join("dist");
    std::fs::create_dir(&root).expect("a folder");
    std::fs::write(
        root.join("shell.js.map"),
        r#"{"version":3,"sources":["../src/App.tsx"],"mappings":"AACA"}"#,
    )
    .expect("a map");
    let heard = an_engine(
        &path,
        Some("{\"type\":\"refused\",\"why\":\"at o (domicile://shell/shell.js:1:15)\"}\n"),
    );

    let shell = Shell { root, ..other() };
    let why = load_shell(&path, &shell, BRIEFLY).expect_err("the engine refused it");

    let app = scratch.path().join("src/App.tsx");
    assert_eq!(
        why,
        CommandError::Refused {
            why: format!("at o ({}:2:1)", app.display())
        }
    );
    heard.join().expect("the engine was listening");
}

#[test]
fn an_engine_that_refused_is_carried_back_in_its_own_words() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some("{\"type\":\"refused\",\"why\":\"load_shell needs a module\"}\n"),
    );

    let why = load_shell(&path, &other(), BRIEFLY).expect_err("the engine refused it");

    assert_eq!(
        why,
        CommandError::Refused {
            why: "load_shell needs a module".to_string()
        }
    );
    assert!(
        why.to_string().contains("load_shell needs a module"),
        "the sentence a person reads dropped the engine's own: {why}"
    );
    heard.join().expect("the engine was listening");
}

#[test]
fn an_engine_whose_shell_page_has_not_committed_says_it_has_no_shell_window() {
    // The engine binds its socket before its first page commits, and refuses
    // `load_shell` with these exact bytes until it does.
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some(
            "{\"type\":\"refused\",\"why\":\"this engine has no shell window to load a shell into\"}\n",
        ),
    );

    let why = load_shell(&path, &other(), BRIEFLY).expect_err("the engine refused it");

    assert_eq!(why, CommandError::NoShellWindow);
    assert!(
        why.to_string()
            .contains("this engine has no shell window to load a shell into"),
        "the sentence a person reads dropped the engine's own: {why}"
    );
    heard.join().expect("the engine was listening");
}

#[test]
fn an_engine_that_is_not_there_is_said_rather_than_waited_for() {
    // This happens while the supervisor replaces a dead engine. Fail fast
    // rather than hang the user's terminal.
    let (_scratch, path) = scratch();

    let why = load_shell(&path, &other(), BRIEFLY).expect_err("nothing is bound there");

    assert_eq!(
        why,
        CommandError::NoEngine {
            path: path.display().to_string()
        }
    );
}

#[test]
fn an_engine_that_takes_the_command_and_says_nothing_is_not_a_shell_that_loaded() {
    // No reply is an error, so the terminal never reports a load that did
    // not happen.
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, None);

    let why = load_shell(&path, &other(), BRIEFLY).expect_err("the engine never answered");

    assert_eq!(
        why,
        CommandError::NoAnswer {
            path: path.display().to_string()
        }
    );
    heard.join().expect("the engine was listening");
}

#[test]
fn the_card_over_a_tried_shell_says_what_the_user_picked() {
    for (answer, pick) in [
        (
            r#"{"type":"trial_card","picked":"keep","change":null}"#,
            CardPick::Keep,
        ),
        (
            r#"{"type":"trial_card","picked":"back","change":null}"#,
            CardPick::Back,
        ),
        (
            r#"{"type":"trial_card","picked":"hidden","change":null}"#,
            CardPick::Hidden,
        ),
        (
            r#"{"type":"trial_card","picked":"undo","change":null}"#,
            CardPick::Asks(TrialAsk::Undo),
        ),
        (
            r#"{"type":"trial_card","picked":"stop","change":null}"#,
            CardPick::Asks(TrialAsk::Stop),
        ),
        (
            r#"{"type":"trial_card","picked":"change","change":"A bigger bar"}"#,
            CardPick::Asks(TrialAsk::Change {
                text: "A bigger bar".to_string(),
            }),
        ),
    ] {
        let (_scratch, path) = scratch();
        let heard = an_engine(&path, Some(format!("{answer}\n").leak()));

        assert_eq!(show_trial_card(&path, &card()), Ok(pick));
        assert_eq!(
            heard.join().expect("the engine was listening"),
            concat!(
                r#"{"type":"show_trial_card","version":1,"revision":7,"trying":"Harbor","#,
                r#""back_to":"Manganese","changes":{"made":1,"changing":false,"note":null}}"#,
                "\n"
            )
        );
    }
}

#[test]
fn a_change_the_engine_says_without_its_words_is_no_pick() {
    for answer in [
        r#"{"type":"trial_card","picked":"change","change":null}"#,
        r#"{"type":"trial_card","picked":"keep","change":"A bigger bar"}"#,
    ] {
        let (_scratch, path) = scratch();
        let _heard = an_engine(&path, Some(format!("{answer}\n").leak()));
        assert!(show_trial_card(&path, &card()).is_err(), "{answer}");
    }
}

#[test]
fn a_trial_that_ends_elsewhere_takes_its_card_down() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"set\"}\n"));

    assert_eq!(hide_trial_card(&path, 8, BRIEFLY), Ok(()));
    assert_eq!(
        heard.join().expect("the engine was listening"),
        "{\"type\":\"hide_trial_card\",\"version\":1,\"revision\":8}\n"
    );
}

fn card() -> TrialCard {
    TrialCard {
        revision: 7,
        trying: "Harbor".to_string(),
        back_to: "Manganese".to_string(),
        changes: Some(TrialChanges {
            made: 1,
            ..TrialChanges::default()
        }),
    }
}

/// A fake engine at `path` that reads one line and replies `with`, or hangs up
/// if `with` is `None`.
fn an_engine(path: &Path, with: Option<&'static str>) -> std::thread::JoinHandle<String> {
    let listener = UnixListener::bind(path).expect("the engine binds its command socket");
    std::thread::spawn(move || {
        let (stream, _) = listener.accept().expect("a supervisor dialed");
        let mut line = String::new();
        BufReader::new(stream.try_clone().expect("the connection is readable"))
            .read_line(&mut line)
            .expect("the supervisor wrote a line");
        if let Some(answer) = with {
            let mut answering = stream;
            answering
                .write_all(answer.as_bytes())
                .expect("the engine answers");
        }
        line
    })
}

/// A temporary directory and an unused socket path in it.
fn scratch() -> (tempfile::TempDir, PathBuf) {
    let directory = tempfile::tempdir().expect("a temp directory");
    let path = directory.path().join("command.sock");
    (directory, path)
}

#[test]
fn the_engine_is_asked_for_the_sites_ad_blocking_and_lists_them() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some(
            "{\"type\":\"site_privacy\",\"sites\":[{\"profile\":\"work\",\"site\":\"nytimes.com\",\"block_ads_and_trackers\":\"off\",\"protections\":{\"hide_device_details\":false}}]}\n",
        ),
    );

    assert_eq!(
        site_privacy(&path, BRIEFLY).expect("the engine listed them"),
        vec![SitePrivacy {
            profile: "work".to_string(),
            site: "nytimes.com".to_string(),
            block_ads_and_trackers: Some(AdBlocking::Off),
            protections: BTreeMap::from([(SiteProtection::HideDeviceDetails, false)]),
            hidden: Vec::new(),
        }]
    );
    assert_eq!(
        heard.join().expect("the engine was listening"),
        site_privacy_line()
    );
}

#[test]
fn the_engine_is_asked_for_site_permissions_and_lists_them() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some(
            "{\"type\":\"site_permissions\",\"defaults\":{\"camera\":\"ask\"},\"sites\":[{\"origin\":\"https://meet.example\",\"permission\":\"camera\",\"setting\":\"allow\"}]}\n",
        ),
    );

    assert_eq!(
        site_permissions(&path, BRIEFLY).expect("the engine listed them"),
        SiteSettings {
            defaults: BTreeMap::from([(Permission::Camera, Setting::Ask)]),
            sites: vec![SitePermission {
                origin: "https://meet.example".to_string(),
                permission: Permission::Camera,
                setting: Setting::Allow,
            }],
        }
    );
    assert_eq!(
        heard.join().expect("the engine was listening"),
        site_permissions_line()
    );
}

#[test]
fn the_engine_is_sent_a_site_s_setting_and_says_it_stored_it() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"set\"}\n"));
    let site = SitePermission {
        origin: "https://meet.example".to_string(),
        permission: Permission::Microphone,
        setting: Setting::Block,
    };

    set_site_permission(&path, &site, BRIEFLY).expect("the engine stored it");

    assert_eq!(
        heard.join().expect("the engine was listening"),
        set_site_permission_line(&site)
    );
}

#[test]
fn the_engine_is_sent_log_levels_and_says_it_set_them() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"set\"}\n"));

    set_log_levels(&path, 0, "*/domicile/*=1", BRIEFLY).expect("the engine set them");

    assert_eq!(
        heard.join().expect("the engine was listening"),
        set_log_levels_line(0, "*/domicile/*=1")
    );
}

#[test]
fn the_engine_lists_media_devices() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some(
            "{\"type\":\"media_devices\",\"cameras\":[],\"microphones\":[{\"id\":\"default\",\"name\":\"Default\"}]}\n",
        ),
    );

    assert_eq!(
        media_devices(&path, BRIEFLY).expect("the engine listed them"),
        MediaDevices {
            cameras: vec![],
            microphones: vec![MediaDevice {
                id: "default".to_string(),
                name: "Default".to_string(),
            }],
        }
    );
    assert_eq!(
        heard.join().expect("the engine was listening"),
        media_devices_line()
    );
}

#[test]
fn the_engine_lists_the_desks_browser_profiles() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some(
            "{\"type\":\"browser_profiles\",\"default_profile\":\"personal\",\"default_private_profile\":\"private\",\"profiles\":[{\"id\":\"work\",\"name\":\"Work\",\"color\":\"#3b82f6\",\"private\":false,\"extensions\":[{\"id\":\"abcdefghijklmnopabcdefghijklmnop\",\"enabled\":true,\"locked\":true}]}],\"sites\":[{\"site\":\"github.com/acme\",\"profile\":\"work\",\"pinned\":true}]}\n",
        ),
    );

    assert_eq!(
        browser_profiles(&path, BRIEFLY).expect("the engine listed them"),
        BrowserProfileList {
            default_profile: "personal".to_string(),
            default_private_profile: "private".to_string(),
            profiles: vec![ListedBrowserProfile {
                id: "work".to_string(),
                name: "Work".to_string(),
                color: "#3b82f6".to_string(),
                private: false,
                extensions: vec![ProfileExtension {
                    id: "abcdefghijklmnopabcdefghijklmnop".to_string(),
                    enabled: true,
                    locked: true,
                }],
            }],
            sites: vec![ListedBrowserSite {
                site: "github.com/acme".to_string(),
                profile: "work".to_string(),
                pinned: true,
            }],
        }
    );
    assert_eq!(
        heard.join().expect("the engine was listening"),
        browser_profiles_line()
    );
}

#[test]
fn the_engine_is_told_to_pin_a_site_and_says_it_stored_it() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"set\"}\n"));

    pin_browser_site(&path, "github.com/acme", "work", BRIEFLY).expect("the engine stored it");

    assert_eq!(
        heard.join().expect("the engine was listening"),
        pin_browser_site_line("github.com/acme", "work")
    );
}

#[test]
fn the_engine_is_sent_a_preferred_media_device_and_says_it_stored_it() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"set\"}\n"));

    set_media_device(&path, MediaKind::Microphone, "default", BRIEFLY)
        .expect("the engine stored it");

    assert_eq!(
        heard.join().expect("the engine was listening"),
        set_media_device_line(MediaKind::Microphone, "default")
    );
}

#[test]
fn the_engine_loads_an_unpacked_extension_and_names_its_id() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some("{\"type\":\"loaded_unpacked\",\"id\":\"abcdefghijklmnopabcdefghijklmnop\"}\n"),
    );
    let directory = Path::new("/home/me/src/my-extension");

    assert_eq!(
        load_unpacked(&path, directory, BRIEFLY).expect("the engine loaded it"),
        "abcdefghijklmnopabcdefghijklmnop"
    );
    assert_eq!(
        heard.join().expect("the engine was listening"),
        load_unpacked_line(directory)
    );
}

#[test]
fn the_engine_uninstalls_an_extension() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"uninstalled\"}\n"));

    uninstall_extension(&path, "abcdefghijklmnopabcdefghijklmnop", BRIEFLY)
        .expect("the engine uninstalled it");

    assert_eq!(
        heard.join().expect("the engine was listening"),
        uninstall_extension_line("abcdefghijklmnopabcdefghijklmnop")
    );
}

#[test]
fn the_engine_lists_the_extensions_the_config_installed() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some("{\"type\":\"config_extensions\",\"ids\":[\"abcdefghijklmnopabcdefghijklmnop\"]}\n"),
    );

    assert_eq!(
        config_extensions(&path, BRIEFLY).expect("the engine listed them"),
        vec!["abcdefghijklmnopabcdefghijklmnop".to_string()]
    );
    assert_eq!(
        heard.join().expect("the engine was listening"),
        config_extensions_line()
    );
}

#[test]
fn the_engine_lists_every_installed_extension() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some(
            "{\"type\":\"extensions\",\"extensions\":[{\"id\":\"abcdefghijklmnopabcdefghijklmnop\",\"name\":\"Tabs\",\"description\":\"\",\"version\":\"1.0\",\"enabled\":true,\"settings\":{}}]}\n",
        ),
    );

    assert_eq!(
        extensions(&path, BRIEFLY).expect("the engine listed them"),
        vec![InstalledExtension {
            id: "abcdefghijklmnopabcdefghijklmnop".to_string(),
            name: "Tabs".to_string(),
            description: String::new(),
            version: "1.0".to_string(),
            enabled: true,
            options_url: None,
            settings: ExtensionSettings::default(),
            icon_path: None,
            commands: vec![],
        }]
    );
    assert_eq!(
        heard.join().expect("the engine was listening"),
        extensions_line()
    );
}

#[test]
fn the_engine_is_told_to_disable_an_extension_and_says_it_stored_it() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"set\"}\n"));

    set_extension_enabled(
        &path,
        "abcdefghijklmnopabcdefghijklmnop",
        false,
        None,
        BRIEFLY,
    )
    .expect("the engine stored it");

    assert_eq!(
        heard.join().expect("the engine was listening"),
        set_extension_enabled_line("abcdefghijklmnopabcdefghijklmnop", false, None)
    );
}

#[test]
fn the_engine_is_told_an_extension_s_settings_and_says_it_stored_them() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"set\"}\n"));
    let settings = ExtensionSettings {
        file_access: Some(true),
        ..ExtensionSettings::default()
    };

    configure_extension(
        &path,
        "abcdefghijklmnopabcdefghijklmnop",
        &settings,
        BRIEFLY,
    )
    .expect("the engine stored them");

    assert_eq!(
        heard.join().expect("the engine was listening"),
        configure_extension_line("abcdefghijklmnopabcdefghijklmnop", &settings)
    );
}

#[test]
fn the_engine_searches_its_history() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some(
            "{\"type\":\"history\",\"items\":[{\"url\":\"https://a.example/\",\"title\":\"A\"}]}\n",
        ),
    );
    let query = HistoryQuery {
        text: "a".to_string(),
        end_time: 1_700_000_000_123.5,
        max_results: 10,
    };

    assert_eq!(
        history(&path, &query, BRIEFLY).expect("the engine searched it"),
        vec![HistoryItem {
            url: "https://a.example/".to_string(),
            title: "A".to_string(),
            favicon: None,
        }]
    );
    assert_eq!(
        heard.join().expect("the engine was listening"),
        history_line(&query)
    );
}

#[test]
fn the_engine_lists_a_page_s_visits() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some("{\"type\":\"visits\",\"times\":[1700000000123.5]}\n"),
    );

    assert_eq!(
        visits(&path, "https://a.example/", BRIEFLY).expect("the engine listed them"),
        vec![1_700_000_000_123.5]
    );
    assert_eq!(
        heard.join().expect("the engine was listening"),
        visits_line("https://a.example/")
    );
}

#[test]
fn the_engine_is_told_to_delete_visits_and_says_it_deleted_them() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"deleted\"}\n"));

    delete_history(&path, &[1_700_000_000_123.5], BRIEFLY).expect("the engine deleted them");

    assert_eq!(
        heard.join().expect("the engine was listening"),
        delete_history_line(&[1_700_000_000_123.5])
    );
}

#[test]
fn the_engine_is_told_to_import_visits_and_says_how_many_it_added() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"imported_visits\",\"added\":1}\n"));
    let visits = [ImportedVisit {
        url: "https://a.example/".into(),
        title: "A".into(),
        time: 1_700_000_000_123.5,
        typed: false,
    }];

    assert_eq!(
        import_visits(&path, &visits, BRIEFLY).expect("the engine added them"),
        1
    );
    assert_eq!(
        heard.join().expect("the engine was listening"),
        import_visits_line(&visits)
    );
}

#[test]
fn the_engine_is_told_to_remove_imported_visits_and_says_it_deleted_them() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"deleted\"}\n"));

    remove_imported_visits(&path, BRIEFLY).expect("the engine deleted them");

    assert_eq!(
        heard.join().expect("the engine was listening"),
        remove_imported_visits_line()
    );
}

#[test]
fn the_engine_is_told_to_clear_browsing_data_and_says_it_cleared_it() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"cleared\"}\n"));
    let data = BrowsingData {
        since: 0.0,
        types: vec!["cookies".to_string()],
        origins: Some(vec!["https://a.example".to_string()]),
    };

    clear_browsing_data(&path, &data, BRIEFLY).expect("the engine cleared it");

    assert_eq!(
        heard.join().expect("the engine was listening"),
        clear_browsing_data_line(&data)
    );
}

#[test]
fn the_engine_lists_its_flags() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some(
            "{\"type\":\"engine_flags\",\"left_out\":true,\"flags\":[{\"id\":\"overlay-scrollbars\",\"name\":\"Overlay Scrollbars\",\"description\":\"\",\"options\":[\"Default\",\"Enabled\"],\"chosen\":1,\"running\":0,\"on\":false}]}\n",
        ),
    );

    assert_eq!(
        engine_flags(&path, BRIEFLY).expect("the engine listed them"),
        EngineFlags {
            flags: vec![EngineFlag {
                id: "overlay-scrollbars".into(),
                name: "Overlay Scrollbars".into(),
                description: String::new(),
                options: vec!["Default".into(), "Enabled".into()],
                chosen: 1,
                running: 0,
                on: Some(false),
                text: None,
                running_text: None,
                unavailable: None,
            }],
            left_out: true,
        }
    );
    assert_eq!(
        heard.join().expect("the engine was listening"),
        engine_flags_line()
    );
}

#[test]
fn the_engine_sets_a_flag_or_says_why_not() {
    let choice = FlagChoice {
        flag: "overlay-scrollbars".into(),
        option: 1,
        text: None,
    };
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"set\"}\n"));
    set_engine_flag(&path, &choice, BRIEFLY).expect("the engine set it");
    assert_eq!(
        heard.join().expect("the engine was listening"),
        set_engine_flag_line(&choice)
    );

    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some("{\"type\":\"refused\",\"why\":\"no flag overlay-scrollbars\"}\n"),
    );
    let error = set_engine_flag(&path, &choice, BRIEFLY).expect_err("the engine refused it");
    assert!(error.to_string().contains("no flag overlay-scrollbars"));
    heard.join().expect("the engine was listening");
}

#[test]
fn the_engine_resets_every_flag() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"set\"}\n"));
    reset_engine_flags(&path, BRIEFLY).expect("the engine reset them");
    assert_eq!(
        heard.join().expect("the engine was listening"),
        reset_engine_flags_line()
    );
}

#[test]
fn the_engine_lists_site_data() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some(
            "{\"type\":\"site_data\",\"sites\":[{\"host\":\"a.example\",\"bytes\":2048.0,\"cookies\":1}]}\n",
        ),
    );

    assert_eq!(
        site_data(&path, BRIEFLY).expect("the engine listed them"),
        vec![SiteData {
            host: "a.example".to_string(),
            bytes: 2048.0,
            cookies: 1,
        }]
    );
    assert_eq!(
        heard.join().expect("the engine was listening"),
        site_data_line()
    );
}

#[test]
fn the_engine_is_told_to_clear_a_host_s_site_data_and_says_it_cleared_it() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"cleared\"}\n"));

    clear_site_data(&path, "a.example", BRIEFLY).expect("the engine cleared it");
    assert_eq!(
        heard.join().expect("the engine was listening"),
        clear_site_data_line("a.example")
    );
}

#[test]
fn the_engine_is_told_to_disable_while_typing_and_says_what_it_does() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some("{\"type\":\"disable_while_typing\",\"enabled\":false}\n"),
    );

    assert!(!disable_while_typing(&path, Some(false), BRIEFLY).expect("the engine set it"));
    assert_eq!(
        heard.join().expect("the engine was listening"),
        disable_while_typing_line(Some(false))
    );
}

#[test]
fn the_engine_sends_a_devtools_method_and_answers_its_result() {
    let (_scratch, path) = scratch();
    let heard = an_engine(
        &path,
        Some("{\"type\":\"devtools\",\"result\":{\"frameId\":\"F\"}}\n"),
    );
    let params = serde_json::json!({"url": "https://example.com/"});

    assert_eq!(
        devtools(
            &path,
            "w7",
            Some(3),
            None,
            false,
            "Page.navigate",
            &params,
            BRIEFLY
        )
        .expect("the page answered"),
        serde_json::json!({"frameId": "F"})
    );
    assert_eq!(
        heard.join().expect("the engine was listening"),
        devtools_line("w7", Some(3), None, false, "Page.navigate", &params)
    );
}

#[test]
fn the_engine_opens_devtools_and_names_its_window() {
    let (_scratch, path) = scratch();
    let heard = an_engine(&path, Some("{\"type\":\"opened\",\"window\":\"d4\"}\n"));

    assert_eq!(
        open_devtools(&path, "shell", BRIEFLY).expect("DevTools opened"),
        "d4"
    );
    assert_eq!(
        heard.join().expect("the engine was listening"),
        open_devtools_line("shell")
    );
}

/// The shell these tests load.
fn other() -> Shell {
    Shell {
        files: ShellFiles::Directory,
        package: ShellPackage::unlisted("/desktops/mine"),
        origins: Vec::new(),
        module: PathBuf::from("shell.js"),
        root: PathBuf::from("/desktops/other"),
    }
}
