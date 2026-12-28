//! `domicile` with no shell on its command line, as the login session runs it.

use std::process::Command;

/// The shell of Domicile's that `domicile` goes looking for with `config` as
/// its config file. None are installed, so it says where it looked.
fn looks_for(config: Option<&str>) -> String {
    let desk = tempfile::tempdir().expect("a directory for the desk");
    let at = |name: &str| desk.path().join(name);
    if let Some(config) = config {
        std::fs::create_dir_all(at("config/domicile")).expect("the config directory");
        std::fs::write(at("config/domicile/domicile.json"), config).expect("the config");
    }
    let output = Command::new(env!("CARGO_BIN_EXE_domicile"))
        .env("HOME", desk.path())
        .env("XDG_CONFIG_HOME", at("config"))
        .env("DOMICILE_COMPOSITOR", at("compositor"))
        .env("DOMICILE_ENGINE", at("engine"))
        .env("DOMICILE_OWN_SCREEN", at("own-screen"))
        .env("DOMICILE_SHELLS", at("shells"))
        .env_remove("DOMICILE_PAGE")
        .output()
        .expect("domicile runs");
    let said = String::from_utf8(output.stderr).expect("the error is UTF-8");
    let shells = format!("{}/", at("shells").display());
    said.split_once(&shells)
        .and_then(|(_, rest)| rest.split_once(','))
        .map(|(name, _)| name.to_string())
        .unwrap_or(said)
}

#[test]
fn a_fresh_install_starts_manganese() {
    assert_eq!(looks_for(None), "manganese");
}

/// Settings creates one like this on the first change.
#[test]
fn a_config_that_names_no_shell_starts_manganese() {
    assert_eq!(looks_for(Some(r#"{ "theme": "dark" }"#)), "manganese");
}

#[test]
fn the_shell_the_config_names_wins() {
    let config = r#"{ "shell": "@domicile-desktop/simple" }"#;
    assert_eq!(looks_for(Some(config)), "simple");
}
