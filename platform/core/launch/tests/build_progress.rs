//! Tests for parsing builder output and drawing the progress bar.

use std::path::PathBuf;

use domicile_control::shell_origin::ShellOrigin;
use domicile_launch::build_progress::{bar, heard, Heard, Step};
use domicile_launch::paint::Paint;
use domicile_launch::shell_path::{Shell, ShellFiles};
use domicile_launch::shell_update::{Current, Installed, Listed, PublisherChange};
use domicile_protocol::{Permission, ShellPackage, ShellPublisher};

fn origin(text: &str) -> ShellOrigin {
    ShellOrigin::try_from(text.to_string()).expect("an origin")
}

#[test]
fn each_step_is_read_off_its_line() {
    assert_eq!(
        heard(r#"{"step":"resolving"}"#),
        Heard::Step(Step::Resolving)
    );
    assert_eq!(
        heard(r#"{"packages":["date-fns","zod"],"step":"installing"}"#),
        Heard::Step(Step::Installing(vec!["date-fns".into(), "zod".into()]))
    );
    assert_eq!(heard(r#"{"step":"bundling"}"#), Heard::Step(Step::Bundling));
}

#[test]
fn a_build_ends_with_the_module_or_why_not() {
    assert_eq!(
        heard(
            r#"{"cached":true,"module":"shell.js","origins":["https://api.example.com"],"package":{"name":"harbor","permissions":["sound"],"publisher":{"repository":"https://github.com/oak/pine"},"reasons":{},"spec":"my-shell"},"root":"/c/k","step":"built"}"#
        ),
        Heard::Built(Shell {
            files: ShellFiles::Directory,
            origins: vec![origin("https://api.example.com")],
            package: ShellPackage {
                spec: "my-shell".to_string(),
                name: Some("harbor".to_string()),
                bundled: false,
                permissions: Some(vec![Permission::Sound]),
                sites: Vec::new(),
                publisher: Some(ShellPublisher {
                    repository: Some("https://github.com/oak/pine".to_string()),
                }),
                reasons: Default::default(),
            },
            root: PathBuf::from("/c/k"),
            module: PathBuf::from("shell.js"),
        })
    );
    assert_eq!(
        heard(r#"{"cached":false,"config":"/c/configs/k.json","shell":true,"step":"evaluated"}"#),
        Heard::Evaluated {
            config: PathBuf::from("/c/configs/k.json"),
            shell: true,
        }
    );
    assert_eq!(
        heard(r#"{"step":"failed","why":"no file at /x"}"#),
        Heard::Failed("no file at /x".into())
    );
}

#[test]
fn a_dev_server_says_where_it_listens() {
    // `domicile dev` loads this, so the engine reads the shell's files from
    // the socket rather than from a directory.
    assert_eq!(
        heard(
            r#"{"module":"domicile-dev-shell.js","origins":[],"package":{"spec":"/desk"},"socket":"/run/dev.sock","step":"serving"}"#
        ),
        Heard::Serving(Shell {
            files: ShellFiles::DevServer,
            origins: Vec::new(),
            package: ShellPackage::unlisted("/desk"),
            root: PathBuf::from("/run/dev.sock"),
            module: PathBuf::from("domicile-dev-shell.js"),
        })
    );
}

#[test]
fn a_build_naming_what_is_not_an_origin_fails_with_why() {
    let line = r#"{"cached":true,"module":"shell.js","origins":["*"],"package":{"spec":"/desk"},"root":"/c/k","step":"built"}"#;
    let Heard::Failed(why) = heard(line) else {
        panic!("a wildcard would let the page load from anywhere");
    };
    assert!(why.contains("'*' is not an origin"), "{why}");
}

#[test]
fn a_build_listing_what_is_not_a_permission_fails_with_why() {
    let line = r#"{"cached":true,"module":"shell.js","origins":[],"package":{"permissions":["everything"],"spec":"/desk"},"root":"/c/k","step":"built"}"#;
    let Heard::Failed(why) = heard(line) else {
        panic!("a name Domicile doesn't know would be refused later, unexplained");
    };
    assert!(why.contains("domicile.permissions"), "{why}");
    assert!(why.contains("`everything`"), "{why}");
}

#[test]
fn a_shell_s_update_is_read_with_what_changed() {
    let line = r#"{"changes":"/c/changes.diff","files":{"packages":{"added":1,"changed":2,"removed":3},"shell":{"added":4,"changed":5,"removed":6}},"from":"1.0.0","name":"oak","packages":[{"from":[],"name":"ms","to":["2.0.0"]}],"spec":"oak","step":"update","to":"1.1.0","unreadable":["oak/a.js"],"waiting":{"age":"a day old","version":"1.2.0"}}"#;
    let Heard::Update(update) = heard(line) else {
        panic!("not an update");
    };
    assert_eq!(update.files.shell.added, 4);
    assert_eq!(update.packages[0].to, ["2.0.0"]);
    assert_eq!(update.published, None);
    assert_eq!(update.waiting.unwrap().version, "1.2.0");
    assert_eq!(heard(r#"{"step":"updated"}"#), Heard::Updated);
    assert_eq!(heard(r#"{"step":"kept"}"#), Heard::Kept);
}

#[test]
fn a_shell_s_version_is_read_with_where_it_stands() {
    assert_eq!(
        heard(
            r#"{"name":"oak","published":"December 2","publisher":{},"step":"installed","version":"1.0.0"}"#
        ),
        Heard::Installed(Installed {
            name: "oak".into(),
            published: Some("December 2".into()),
            publisher: Some(ShellPublisher { repository: None }),
            version: "1.0.0".into(),
        })
    );
    assert_eq!(
        heard(r#"{"spec":"oak","step":"current","version":"1.0.0"}"#),
        Heard::Current(Current {
            spec: "oak".into(),
            version: "1.0.0".into(),
            waiting: None,
        })
    );
    assert_eq!(
        heard(r#"{"from":"1.0.0","spec":"oak","step":"listed","to":"2.0.0"}"#),
        Heard::Listed(Listed {
            from: "1.0.0".into(),
            spec: "oak".into(),
            to: Some("2.0.0".into()),
            why: None,
        })
    );
    assert_eq!(heard(r#"{"step":"looking"}"#), Heard::Step(Step::Looking));
    assert_eq!(bar(Paint::PLAIN, &Step::Looking), "  ⠁ Looking for updates");
}

#[test]
fn an_update_says_how_its_publisher_compares() {
    let compared = |publisher: &str| match heard(&format!(
        r#"{{"changes":"/c.diff","files":{{"packages":{{"added":0,"changed":0,"removed":0}},"shell":{{"added":0,"changed":0,"removed":0}}}},"from":"1.0.0","name":"oak","packages":[],{publisher}"spec":"oak","step":"update","to":"1.1.0","unreadable":[]}}"#
    )) {
        Heard::Update(update) => update.publisher,
        other => panic!("not an update: {other:?}"),
    };
    assert_eq!(compared(""), None);
    assert_eq!(
        compared(r#""publisher":{"change":"other","from":"a","to":"b"},"#),
        Some(PublisherChange::Other {
            from: "a".into(),
            to: "b".into()
        })
    );
    assert_eq!(
        compared(r#""publisher":{"change":"lost","from":"a"},"#),
        Some(PublisherChange::Lost { from: "a".into() })
    );
    assert_eq!(
        compared(r#""publisher":{"change":"unknown"},"#),
        Some(PublisherChange::Unknown)
    );
}

#[test]
fn anything_else_is_the_build_s_log() {
    // Panda logs timings to the same stdout.
    assert_eq!(
        heard("🐼 info [hrtime] Extracted in (2185.91ms)"),
        Heard::Log("🐼 info [hrtime] Extracted in (2185.91ms)".into())
    );
    assert_eq!(
        heard(r#"{"step":"teleporting"}"#),
        Heard::Log(r#"{"step":"teleporting"}"#.into())
    );
}

#[test]
fn the_bar_fills_with_the_steps() {
    assert_eq!(
        bar(Paint::PLAIN, &Step::Resolving),
        "  ⠁ Building shell · reading what it imports"
    );
    assert_eq!(
        bar(Paint::PLAIN, &Step::Installing(vec!["date-fns".into()])),
        "  ⠃ Building shell · installing date-fns"
    );
    assert_eq!(
        bar(Paint::COLOR, &Step::Bundling),
        "  \x1b[36m⠇\x1b[0m Building shell \x1b[2m·\x1b[0m bundling"
    );
}
