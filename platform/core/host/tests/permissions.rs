//! Which permission each message from a shell needs, and what a shell without
//! it is told.

use domicile_host::permissions::{needs, Needs, Refusal, Shell};
use domicile_host::shell_answers::ShellAnswers;
use domicile_host::shell_questions::ShellPermissions;
use domicile_protocol::{
    AccountDialog, ChromeMessage, ConfigKey, FileChooserDialog, HostMessage, Permission,
    PortalAnswer, PortalKind, PortalRequest, PortalWallpaper, RecordedSource, ScriptedRecording,
    ShellPackage, Signal, SystemError, SystemErrorKind, SystemReply, SystemRequest, WatchTopic,
};

/// What the libraries send, one call a line.
const RECORDED: [&str; 2] = [
    include_str!("../../protocol/wire/lock-screen-readouts.jsonl"),
    include_str!("../../protocol/wire/system-parts.jsonl"),
];

fn asks(request: SystemRequest) -> Needs {
    needs(&ChromeMessage::SystemRequest { id: 1, request })
}

fn one(permission: Permission) -> Needs {
    Needs::AnyOf(vec![permission])
}

fn read(path: &str) -> SystemRequest {
    SystemRequest::ReadFile {
        path: path.into(),
        offset: 0,
        length: None,
    }
}

fn run(argv: &[&str]) -> SystemRequest {
    SystemRequest::Spawn {
        argv: argv.iter().map(|word| word.to_string()).collect(),
        cwd: None,
        env: Default::default(),
        stdin: false,
    }
}

#[test]
fn drawing_the_desktop_needs_nothing() {
    for message in [
        ChromeMessage::FocusChrome,
        ChromeMessage::CloseApp { app_id: "a".into() },
        ChromeMessage::Lock,
        ChromeMessage::SyncFrames,
    ] {
        assert_eq!(needs(&message), Needs::Nothing, "{message:?}");
    }
}

#[test]
fn driving_what_was_allowed_needs_nothing() {
    for request in [
        SystemRequest::Unwatch,
        SystemRequest::CloseStdin,
        SystemRequest::Stdin { data: "a".into() },
        SystemRequest::Kill {
            signal: Signal::Term,
        },
    ] {
        assert_eq!(asks(request.clone()), Needs::Nothing, "{request:?}");
    }
}

#[test]
fn a_file_needs_files_and_the_kernels_only_hardware() {
    assert_eq!(asks(read(".ssh/id_ed25519")), one(Permission::Files));
    for outside in ["/sys/../etc/passwd", "/system", "sys/class", "/"] {
        assert_eq!(asks(read(outside)), one(Permission::Files), "{outside}");
    }
    assert_eq!(
        asks(read("/sys/class/dmi/id/sys_vendor")),
        Needs::AnyOf(vec![Permission::Hardware, Permission::Files])
    );
    assert_eq!(
        asks(SystemRequest::WriteFile {
            path: "/sys/class/leds/a/brightness".into(),
            data: "1".into(),
            atomic: false,
        }),
        one(Permission::Files)
    );
}

#[test]
fn a_program_needs_programs_by_either_message() {
    assert_eq!(asks(run(&["sh", "-c", "id"])), one(Permission::Programs));
    assert_eq!(
        needs(&ChromeMessage::Spawn {
            command: vec!["foot".into()],
            from: None,
        }),
        one(Permission::Programs)
    );
}

/// A settings change can name the program `commands` or `terminal` starts.
#[test]
fn switching_a_profiles_extensions_needs_only_extensions() {
    let any = Needs::AnyOf(vec![Permission::Extensions, Permission::Programs]);
    let name = |name: &str| ConfigKey::Name(name.into());
    let path = vec![
        name("browser"),
        name("profiles"),
        name("work"),
        name("extensions"),
    ];
    let set = |path| ChromeMessage::SetConfigOverride {
        path,
        value: "[]".into(),
    };
    assert_eq!(needs(&set(path.clone())), any);
    assert_eq!(needs(&ChromeMessage::WhichConfigOverrides), any);
    let watch = |topics: &[WatchTopic]| ChromeMessage::Watch {
        topics: topics.to_vec(),
    };
    assert_eq!(
        needs(&watch(&[WatchTopic::Windows, WatchTopic::ConfigOverrides])),
        any
    );
    assert_eq!(needs(&watch(&[WatchTopic::Windows])), Needs::Nothing);
    // The profile around it, whose other settings are not the extensions'.
    assert_eq!(needs(&set(path[..3].to_vec())), one(Permission::Programs));
}

#[test]
fn changing_a_setting_needs_programs() {
    assert_eq!(
        needs(&ChromeMessage::SetConfigOverride {
            path: vec![],
            value: "{}".into(),
        }),
        one(Permission::Programs)
    );
}

#[test]
fn a_librarys_call_needs_its_own_permission_or_a_broad_one() {
    for line in RECORDED.iter().flat_map(|calls| calls.lines()) {
        let Recorded { library, request } = serde_json::from_str(line).expect("a recorded call");
        let Needs::AnyOf(any) = asks(request) else {
            panic!("needs nothing: {line}");
        };
        assert!(any.contains(&permission(&library)), "{line}");
        // Libraries share one call: a service of theirs came or went.
        if !line.contains("NameOwnerChanged") {
            assert!(any.iter().skip(1).all(is_broad), "{line}");
        }
    }
}

#[derive(serde::Deserialize)]
struct Recorded {
    library: String,
    request: SystemRequest,
}

fn permission(library: &str) -> Permission {
    match library {
        "assistant" | "assistant-voice" => Permission::Assistant,
        "system-battery" => Permission::Battery,
        "system-backlight" => Permission::Brightness,
        "system-audio" => Permission::Sound,
        "system-bluetooth" => Permission::Bluetooth,
        "system-network" => Permission::Network,
        "miracast" => Permission::Casting,
        "idle-inhibitor" => Permission::KeepAwake,
        "system-apps" => Permission::WebPages,
        "dbusmenu" => Permission::Menus,
        "dictation" => Permission::Dictation,
        "dictation-typing" => Permission::ScreenKeyboard,
        "failure-notices" => Permission::Notify,
        "icon-theme" => Permission::IconTheme,
        "mail-notices" => Permission::Notify,
        "system-media" => Permission::Media,
        other => panic!("no permission for {other}"),
    }
}

fn is_broad(permission: &Permission) -> bool {
    matches!(
        permission,
        Permission::Files | Permission::Programs | Permission::Dbus
    )
}

#[test]
fn opening_an_address_needs_links_and_an_application_apps() {
    let open = SystemRequest::OpenAddress {
        url: "https://example.com/".into(),
    };
    assert_eq!(asks(open), one(Permission::Links));
    let open = SystemRequest::OpenApp {
        id: "foot.desktop".into(),
        from: None,
    };
    assert_eq!(asks(open), one(Permission::Apps));
}

/// The dialog names what is seen and where it goes. Without it the caller
/// does, which only the command line needs.
#[test]
fn a_picture_the_user_does_not_pick_needs_programs() {
    let picture = |file: Option<&str>| {
        asks(SystemRequest::Screenshot {
            file: file.map(String::from),
        })
    };
    assert_eq!(picture(None), one(Permission::Screen));
    assert_eq!(picture(Some("/home/a/b.png")), one(Permission::Programs));

    let recording = |scripted| asks(SystemRequest::ScreenRecord { scripted });
    assert_eq!(recording(None), one(Permission::Screen));
    assert_eq!(
        recording(Some(ScriptedRecording {
            source: RecordedSource::Monitor { name: "a".into() },
            silent: false,
            microphone: None,
            seconds: None,
        })),
        one(Permission::Programs)
    );
}

#[test]
fn answering_for_the_user_needs_a_permission_of_its_own() {
    assert_eq!(
        needs(&ChromeMessage::AnswerPortalRequest {
            id: 1,
            answer: PortalAnswer::Canceled,
        }),
        one(Permission::AppRequests)
    );
    assert_eq!(
        needs(&ChromeMessage::ReplyToNotification {
            id: 1,
            text: "a".into(),
        }),
        one(Permission::NotificationCenter)
    );
    assert_eq!(
        needs(&ChromeMessage::AnswerAgent {
            seat: "a".into(),
            window: "b".into(),
            hand_over: true,
        }),
        one(Permission::Agents)
    );
}

fn shell(permissions: Option<Vec<Permission>>) -> Shell {
    Shell::named(
        Some(ShellPackage {
            spec: "a-shell@1.0.0".into(),
            name: None,
            bundled: true,
            permissions,
            sites: Vec::new(),
            publisher: None,
            reasons: Default::default(),
        }),
        ShellPermissions::default(),
    )
}

fn asking(request: SystemRequest) -> ChromeMessage {
    ChromeMessage::SystemRequest { id: 7, request }
}

#[test]
fn a_shell_may_do_what_its_package_lists() {
    let shell = shell(Some(vec![Permission::Hardware]));
    let in_sys = asking(read("/sys/class/dmi/id/sys_vendor"));
    assert_eq!(shell.refusal(&in_sys), None);
    assert_eq!(shell.refusal(&ChromeMessage::FocusChrome), None);
    assert_eq!(
        shell.refusal(&asking(read("notes.txt"))),
        Some(Refusal {
            why: LACKS_FILES.into(),
            answer: Some(HostMessage::SystemReply {
                id: 7,
                reply: SystemReply::Failed {
                    error: SystemError {
                        kind: SystemErrorKind::PermissionDenied,
                        message: LACKS_FILES.into(),
                    },
                },
            }),
        })
    );
}

const LACKS_FILES: &str =
    r#"a-shell@1.0.0 needs "files" in its package.json's domicile.permissions"#;

#[test]
fn a_shell_that_lists_nothing_may_do_nothing_and_one_with_no_list_everything() {
    let start = ChromeMessage::Spawn {
        command: vec!["foot".into()],
        from: None,
    };
    let refused = shell(Some(vec![])).refusal(&start).expect("a refusal");
    assert_eq!(refused.answer, None, "a page waits for no answer to it");
    assert_eq!(shell(None).refusal(&start), None);
    assert_eq!(Shell::default().refusal(&start), None);
}

/// The page matches these answers to its questions in order.
#[test]
fn a_file_missing_from_a_picked_folder_is_not_found() {
    let home = tempfile::tempdir().expect("a directory");
    let home = home.path().canonicalize().expect("it is there");
    std::fs::create_dir(home.join("Lake")).expect("made");
    std::os::unix::fs::symlink(home.join("gone"), home.join("Lake/out")).expect("linked");
    let mut answers = ShellAnswers::load(home.join("answers.json")).expect("no file yet");
    let harbor = ShellPackage {
        permissions: Some(vec![]),
        ..ShellPackage::unlisted("github:harbor/shell")
    };
    let lake = home.join("Lake").to_string_lossy().into_owned();
    answers.give_folder(&harbor.spec, lake).expect("saved");
    let permissions = ShellPermissions::default();
    permissions.keep(answers);
    let shell = Shell::named(Some(harbor), permissions);

    let said = |path: &str| {
        let path = home.join(path).to_string_lossy().into_owned();
        let refusal = shell.refusal(&ChromeMessage::SystemRequest {
            id: 1,
            request: SystemRequest::Stat { path },
        });
        match refusal.expect("it is no file").answer {
            Some(HostMessage::SystemReply {
                reply: SystemReply::Failed { error },
                ..
            }) => error.kind,
            other => panic!("no failure: {other:?}"),
        }
    };
    assert_eq!(said("Lake/gone.jpg"), SystemErrorKind::NotFound);
    for elsewhere in ["gone.jpg", "Lake/out", "Lake/../gone.jpg", "Lake/gone/.."] {
        let kind = said(elsewhere);
        assert_eq!(kind, SystemErrorKind::PermissionDenied, "{elsewhere}");
    }
}

#[test]
fn a_refused_settings_change_is_answered() {
    let refused = shell(Some(vec![]))
        .refusal(&ChromeMessage::WhichConfigOverrides)
        .expect("a refusal");
    assert_eq!(
        refused.answer,
        Some(HostMessage::ConfigOverrides {
            overrides: vec![],
            refused: Some(refused.why),
        })
    );
}

#[test]
fn a_shell_is_told_only_what_it_may_know() {
    let clipboard = HostMessage::Clipboard { entries: vec![] };
    let notifications = HostMessage::Notifications { items: vec![] };
    let reader = shell(Some(vec![Permission::ClipboardHistory]));
    assert!(reader.told(&clipboard).is_some());
    assert_eq!(reader.told(&notifications), None);
    assert!(reader.told(&HostMessage::Locked { locked: true }).is_some());
    assert!(shell(None).told(&clipboard).is_some());
}

/// A file dialog lists the user's files, so it takes `files` too.
#[test]
fn a_shell_without_the_users_files_hears_of_no_file_dialog() {
    let request = |id, kind| PortalRequest {
        id,
        app_id: "com.example.App".into(),
        parent_app_id: None,
        kind,
    };
    let account = request(
        1,
        PortalKind::Account(AccountDialog {
            reason: None,
            name: "Ada".into(),
            image: None,
        }),
    );
    let files = request(
        2,
        PortalKind::FileChooser(FileChooserDialog::open("Attach".into(), "/home/ada".into())),
    );
    let asked = |items: &[&PortalRequest]| HostMessage::PortalRequests {
        items: items.iter().copied().cloned().collect(),
        capturing: vec![],
        shortcuts: vec![],
        wallpaper: PortalWallpaper::default(),
        agents_full_control: false,
    };
    let both = asked(&[&account, &files]);

    let answers = shell(Some(vec![Permission::AppRequests]));
    assert_eq!(answers.told(&both).as_deref(), Some(&asked(&[&account])));
    assert!(answers.answers_app(&account.kind));
    assert!(!answers.answers_app(&files.kind));

    let reads = shell(Some(vec![Permission::AppRequests, Permission::Files]));
    assert_eq!(reads.told(&both).as_deref(), Some(&both));
    assert!(reads.answers_app(&files.kind));
    assert_eq!(shell(Some(vec![Permission::Files])).told(&both), None);
}

/// The log and the page say to ask, not to list it again.
#[test]
fn a_shell_the_user_has_not_answered_about_is_told_to_ask() {
    let shell = Shell::named(
        Some(ShellPackage {
            spec: "a-shell@1.0.0".into(),
            name: None,
            bundled: false,
            permissions: Some(vec![Permission::Sound, Permission::Files]),
            sites: Vec::new(),
            publisher: None,
            reasons: Default::default(),
        }),
        ShellPermissions::default(),
    );
    let refused = shell
        .refusal(&asking(read("notes.txt")))
        .expect("the user has not allowed it");
    assert_eq!(
        refused.why,
        r#"a-shell@1.0.0 has not been allowed "files" by the user; domicile.permissions.ask() asks them"#
    );
    assert_eq!(shell.allowed(), Some(vec![Permission::Sound]));
}

#[test]
fn asking_for_a_permission_needs_none() {
    for request in [
        SystemRequest::Permissions,
        SystemRequest::AskPermission {
            permission: Permission::Screen,
            site: None,
            reason: None,
        },
    ] {
        assert_eq!(asks(request.clone()), Needs::Nothing, "{request:?}");
    }
}
