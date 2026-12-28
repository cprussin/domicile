//! The shell the user kept after trying it, in Domicile's state directory.

use std::path::{Path, PathBuf};

use domicile_launch::kept_shell::KeptShells;

fn kept_in(state: &Path, configured: &str) -> KeptShells {
    KeptShells::new(state.join("domicile"), configured.to_string())
}

#[test]
fn nothing_is_kept_until_the_user_keeps_a_shell() {
    let state = tempfile::tempdir().expect("a directory");
    assert_eq!(kept_in(state.path(), "/mine/shell.js").shell(), Ok(None));
}

#[test]
fn a_kept_shell_is_the_one_the_next_run_starts_on() {
    let state = tempfile::tempdir().expect("a directory");
    kept_in(state.path(), "/mine/shell.js")
        .keep("harbor-shell@2.4.0")
        .expect("a writable state directory");
    assert_eq!(
        kept_in(state.path(), "/mine/shell.js").shell(),
        Ok(Some("harbor-shell@2.4.0".to_string()))
    );
}

#[test]
fn naming_another_shell_in_the_config_wins_over_the_kept_one() {
    let state = tempfile::tempdir().expect("a directory");
    kept_in(state.path(), "/mine/shell.js")
        .keep("harbor-shell@2.4.0")
        .expect("a writable state directory");
    assert_eq!(kept_in(state.path(), "/other/shell.js").shell(), Ok(None));
}

#[test]
fn a_shell_nix_built_again_is_still_the_configured_one() {
    // Every Home Manager generation builds its shell into a new store path.
    let state = tempfile::tempdir().expect("a directory");
    let built = |hash: &str| format!("/nix/store/{hash}-domicile-config/shell/shell.js");
    kept_in(state.path(), &built("0c0nwbzz6dqcbyzbh0vspkg0cbbxhkbb"))
        .keep("harbor-shell@2.4.0")
        .expect("a writable state directory");
    assert_eq!(
        kept_in(state.path(), &built("1v8bz5ga25ppaxcyl3p7ydspkhqzjcnl")).shell(),
        Ok(Some("harbor-shell@2.4.0".to_string()))
    );
}

#[test]
fn keeping_the_configured_shell_keeps_nothing() {
    let state = tempfile::tempdir().expect("a directory");
    let kept = kept_in(state.path(), "/mine/shell.js");
    kept.keep("harbor-shell@2.4.0").expect("writable");
    kept.keep("/mine/shell.js").expect("writable");
    assert_eq!(kept.shell(), Ok(None));
    assert_eq!(
        files_in(&state.path().join("domicile")),
        Vec::<PathBuf>::new()
    );
}

#[test]
fn a_forgotten_shell_is_no_longer_kept() {
    let state = tempfile::tempdir().expect("a directory");
    let kept = kept_in(state.path(), "/mine/shell.js");
    kept.keep("harbor-shell@2.4.0").expect("writable");
    kept.forget().expect("writable");
    assert_eq!(kept.shell(), Ok(None));
    // Going back twice is no error: the file may have been deleted by hand.
    assert_eq!(kept.forget(), Ok(()));
}

#[test]
fn a_file_that_is_no_kept_shell_says_which_file() {
    let state = tempfile::tempdir().expect("a directory");
    let kept = kept_in(state.path(), "/mine/shell.js");
    kept.keep("harbor-shell@2.4.0").expect("writable");
    let file = files_in(&state.path().join("domicile")).remove(0);
    std::fs::write(&file, "{}").expect("writable");
    let why = kept.shell().expect_err("not a kept shell");
    assert!(why.contains(&file.display().to_string()), "{why}");
}

fn files_in(directory: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(directory)
        .expect("the state directory")
        .map(|entry| entry.expect("an entry").path())
        .collect()
}
