//! Tests for parsing builder output and drawing the progress bar.

use std::path::PathBuf;

use domicile_control::shell_origin::ShellOrigin;
use domicile_launch::build_progress::{bar, heard, Heard, Step};
use domicile_launch::paint::Paint;
use domicile_launch::shell_path::{Shell, ShellFiles};
use domicile_protocol::{Permission, ShellPackage};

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
            r#"{"cached":true,"module":"shell.js","origins":["https://api.example.com"],"package":{"name":"harbor","permissions":["sound"],"spec":"my-shell"},"root":"/c/k","step":"built"}"#
        ),
        Heard::Built(Shell {
            files: ShellFiles::Directory,
            origins: vec![origin("https://api.example.com")],
            package: ShellPackage {
                spec: "my-shell".to_string(),
                name: Some("harbor".to_string()),
                bundled: false,
                permissions: Some(vec![Permission::Sound]),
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
