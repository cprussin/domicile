//! Tests that a compositor started after a crash or at a login runs on the
//! last config the desktop took up when the config on disk has a mistake.

mod running;

use domicile_protocol::{ChromeMessage, HostMessage, Notification};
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
const ANOTHER_MISTAKE: &str = r#"{ "thme": {} }"#;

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
fn a_first_login_with_a_mistake_starts_on_the_defaults() {
    let directory = tempfile::tempdir().expect("a directory");
    let kept = directory.path().join("last-config.json");

    let compositor = Compositor::started_whatever_its_config(A_MISTAKE, &kept);

    let mut chrome = compositor.chrome();
    let compositor_took = std::fs::read_to_string(&kept).expect("it keeps the config it took");
    assert_eq!(compositor_took, "{}");
    compositor.reconfigure(A_12_HOUR_CLOCK);
    chrome
        .wait_for(|message| matches!(message, HostMessage::ShellConfig { options, .. } if options.contains("12h")))
        .expect("the fixed config is taken up");
}

#[test]
fn a_kept_config_that_does_not_load_gives_the_defaults_too() {
    let directory = tempfile::tempdir().expect("a directory");
    let kept = directory.path().join("last-config.json");
    std::fs::write(&kept, A_MISTAKE).expect("the kept config is written");

    let compositor = Compositor::started_whatever_its_config(AN_UNKNOWN_LAYOUT, &kept);

    compositor.chrome();
    let compositor_took = std::fs::read_to_string(&kept).expect("it keeps the config it took");
    assert_eq!(compositor_took, "{}");
}

#[test]
fn a_config_that_loads_wins_over_the_kept_one() {
    let directory = tempfile::tempdir().expect("a directory");
    let kept = directory.path().join("kept-config.json");
    std::fs::write(&kept, A_12_HOUR_CLOCK).expect("the kept config is written");

    let compositor = Compositor::started_keeping_its_config(A_24_HOUR_CLOCK, &kept);

    assert_eq!(clock(&mut compositor.chrome()), "24h");
}

#[test]
fn a_mistake_saved_while_the_desk_runs_is_told_once_until_it_is_fixed() {
    let directory = tempfile::tempdir().expect("a directory");
    let kept = directory.path().join("kept-config.json");
    let compositor = Compositor::started_keeping_its_config(A_12_HOUR_CLOCK, &kept);
    let mut chrome = compositor.chrome();
    assert_eq!(clock(&mut chrome), "12h");

    compositor.reconfigure(A_MISTAKE);
    let told = notifications(&mut chrome, 1);
    assert_eq!(told[0].summary, "Your config has a mistake");
    assert!(told[0].body.starts_with("line 1, column "), "{told:?}");

    // Dismissed, and the same mistake saved again: not told again. The fix
    // after it is what the desk says next.
    chrome
        .say(&ChromeMessage::DismissNotifications {
            ids: vec![told[0].id],
        })
        .expect("it is dismissed");
    notifications(&mut chrome, 0);
    compositor.reconfigure(A_MISTAKE);
    std::thread::sleep(std::time::Duration::from_millis(500));
    compositor.reconfigure(ANOTHER_MISTAKE);
    let told = notifications(&mut chrome, 1);
    assert!(told[0].body.contains("unknown field `thme`"), "{told:?}");

    compositor.reconfigure(A_24_HOUR_CLOCK);
    notifications(&mut chrome, 0);
}

/// The next notifications the shell hears that are `count`.
fn notifications(chrome: &mut Chrome, count: usize) -> Vec<Notification> {
    let told = chrome
        .wait_for(|message| {
            matches!(message, HostMessage::Notifications { items } if items.len() == count)
        })
        .expect("the shell hears its notifications");
    // Such as the empty list it hears as it connects.
    chrome.pass_over_heard();
    let HostMessage::Notifications { items } = told else {
        unreachable!("the wait matched on the variant");
    };
    items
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
