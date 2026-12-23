//! Where the versions of shell packages are remembered.

use std::path::PathBuf;

use domicile_launch::shell_pins::pins_directory;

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
