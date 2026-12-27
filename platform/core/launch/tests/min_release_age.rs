//! How long the user waits for a new version of a shell, from their config.

use domicile_launch::min_release_age::{min_release_age, wait_while_running};

#[test]
fn it_is_the_config_s_days_and_the_other_keys_are_left_alone() {
    assert_eq!(
        min_release_age(r#"{ "min_release_age": 7, "not_a_key": 1 }"#),
        Ok(Some(7))
    );
}

#[test]
fn there_is_no_wait_unless_the_config_sets_one() {
    assert_eq!(min_release_age("{}"), Ok(None));
    assert_eq!(min_release_age(r#"{ "min_release_age": null }"#), Ok(None));
}

#[test]
fn a_wait_that_does_not_read_is_refused_rather_than_skipped() {
    for text in [r#"{ "min_release_age": "a week" }"#, "{ min_release_age"] {
        let why = min_release_age(text).unwrap_err();
        assert!(why.contains("min_release_age"), "{why}");
    }
}

#[test]
fn a_running_desktop_with_no_config_yet_has_no_wait() {
    let home = tempfile::tempdir().unwrap();
    let config = home.path().join("domicile.json");
    assert_eq!(wait_while_running(&config), Ok(None));
    std::fs::write(&config, r#"{ "min_release_age": 7 }"#).unwrap();
    assert_eq!(wait_while_running(&config), Ok(Some(7)));
    std::fs::write(&config, "{ min_release_age").unwrap();
    assert!(wait_while_running(&config).is_err());
}
