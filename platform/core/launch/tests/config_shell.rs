//! Tests for the shell a JSON config names.

use std::path::PathBuf;

use domicile_launch::config_shell::shell_in;

fn config(text: &str) -> (tempfile::TempDir, PathBuf) {
    let directory = tempfile::tempdir().expect("a directory");
    let config = directory.path().join("domicile.json");
    std::fs::write(&config, text).expect("the config is written");
    (directory, config)
}

#[test]
fn a_config_names_its_shell_or_none() {
    let (_kept, names_one) = config(r#"{"shell": "@domicile-desktop/manganese"}"#);
    assert_eq!(
        shell_in(&names_one),
        Ok(Some("@domicile-desktop/manganese".to_string()))
    );

    let (_kept, names_none) = config(r#"{"theme": {"mode": "light"}}"#);
    assert_eq!(shell_in(&names_none), Ok(None));
}

#[test]
fn a_config_with_a_mistake_is_named_with_where_it_is() {
    let (_kept, broken) = config(r#"{"shell": "@domicile-desktop/manganese",}"#);
    let why = shell_in(&broken).expect_err("it does not parse");
    assert!(why.contains(&broken.display().to_string()), "{why}");
    assert!(why.contains("line 1 column 41"), "{why}");
}

#[test]
fn a_config_that_cannot_be_read_is_named() {
    let (kept, _) = config("{}");
    let missing = kept.path().join("missing.json");
    let why = shell_in(&missing).expect_err("there is no such file");
    assert!(why.contains(&missing.display().to_string()), "{why}");
}
