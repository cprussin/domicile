//! Tests that a compositor started after a crash runs on the last config the
//! desktop took up when the config on disk has a mistake.

mod running;

use domicile_protocol::HostMessage;
use test_chrome::Chrome;

use crate::running::Compositor;

const A_12_HOUR_CLOCK: &str = r#"{ "shell_options": { "clock": "12h" } }"#;
const A_24_HOUR_CLOCK: &str = r#"{ "shell_options": { "clock": "24h" } }"#;
/// Parses, but xkb has no such layout.
const AN_UNKNOWN_LAYOUT: &str = r#"{
    "input": { "keyboard": { "xkb_layout": "nonsense" } },
    "shell_options": { "clock": "24h" }
}"#;
const A_MISTAKE: &str = r#"{ "shell_options": { "clock": "#;

#[test]
fn a_mistake_in_the_config_does_not_stop_the_next_compositor() {
    let directory = tempfile::tempdir().expect("a directory");
    let kept = directory.path().join("kept-config.json");
    let first = Compositor::started_keeping_its_config(A_12_HOUR_CLOCK, &kept);
    let mut chrome = first.chrome();
    assert_eq!(clock(&mut chrome), "12h");
    first.reconfigure(A_24_HOUR_CLOCK);
    assert_eq!(clock(&mut chrome), "24h");
    first.reconfigure(A_MISTAKE);
    first.crash();

    let next = Compositor::started_keeping_its_config(A_MISTAKE, &kept);

    let mut chrome = next.chrome();
    assert_eq!(clock(&mut chrome), "24h");
    next.reconfigure(A_12_HOUR_CLOCK);
    assert_eq!(clock(&mut chrome), "12h");
}

#[test]
fn an_unknown_layout_does_not_stop_the_next_compositor() {
    let directory = tempfile::tempdir().expect("a directory");
    let kept = directory.path().join("kept-config.json");
    let first = Compositor::started_keeping_its_config(A_12_HOUR_CLOCK, &kept);
    let mut chrome = first.chrome();
    assert_eq!(clock(&mut chrome), "12h");
    first.reconfigure(AN_UNKNOWN_LAYOUT);
    assert_eq!(clock(&mut chrome), "24h");
    first.crash();

    let next = Compositor::started_keeping_its_config(AN_UNKNOWN_LAYOUT, &kept);

    assert_eq!(clock(&mut next.chrome()), "12h");
}

#[test]
fn a_config_that_loads_wins_over_the_kept_one() {
    let directory = tempfile::tempdir().expect("a directory");
    let kept = directory.path().join("kept-config.json");
    std::fs::write(&kept, A_12_HOUR_CLOCK).expect("the kept config is written");

    let compositor = Compositor::started_keeping_its_config(A_24_HOUR_CLOCK, &kept);

    assert_eq!(clock(&mut compositor.chrome()), "24h");
}

/// The clock the next `shell_config` carries.
fn clock(chrome: &mut Chrome) -> String {
    let told = chrome
        .wait_for(|message| matches!(message, HostMessage::ShellConfig { .. }))
        .expect("the shell hears its options");
    let HostMessage::ShellConfig { options, .. } = told else {
        unreachable!("the wait matched on the variant");
    };
    let options: serde_json::Value = serde_json::from_str(&options).expect("the options are JSON");
    options["clock"].as_str().expect("a clock").to_string()
}
