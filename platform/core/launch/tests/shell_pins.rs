//! Where the versions of shell packages are remembered.

use std::path::PathBuf;

use domicile_launch::shell_pins::{pinned, pins_directory};

#[test]
fn pins_are_state_so_clearing_the_cache_keeps_them() {
    let env = |name: &str| (name == "HOME").then(|| "/home/somebody".to_string());
    assert_eq!(
        pins_directory(&env),
        Some(PathBuf::from("/home/somebody/.local/state/domicile/shells"))
    );
}

#[test]
fn nowhere_is_invented_to_keep_them() {
    assert_eq!(pins_directory(&|_| None), None);
}

#[test]
fn the_shells_with_a_pin_are_listed_by_the_names_they_were_asked_for() {
    let pins = tempfile::tempdir().unwrap();
    std::fs::write(
        pins.path().join("b.json"),
        r#"{"spec":"oak","manifest":"{}","lock":"{}"}"#,
    )
    .unwrap();
    std::fs::write(pins.path().join("a.json"), r#"{"spec":"elm"}"#).unwrap();
    std::fs::write(pins.path().join("c.json"), "not a pin").unwrap();
    assert_eq!(pinned(pins.path()), ["elm", "oak"]);
    assert!(pinned(&pins.path().join("none")).is_empty());
}
