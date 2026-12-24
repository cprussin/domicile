//! The compositor's program checks a passphrase for the launcher, which asks on
//! the console, and nothing but the right one gets the answer that opens it.

mod running;

use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use domicile_launch::console_lock::{CHECK_FLAG, COULD_NOT_CHECK, OPENS, REFUSES};

use crate::running::{declare_the_service, THE_PASSPHRASE};

/// The exit code for `typed`, checked with the services in `confdir`.
fn answer(typed: &str, config: &Path, confdir: &Path) -> Option<i32> {
    let mut check = Command::new(env!("CARGO_BIN_EXE_domicile-compositor"))
        .arg(CHECK_FLAG)
        .arg(config)
        .arg(confdir)
        .stdin(Stdio::piped())
        .spawn()
        .expect("the check starts");
    check
        .stdin
        .take()
        .expect("its stdin is piped")
        .write_all(typed.as_bytes())
        .expect("the check reads");
    check.wait().expect("the check ends").code()
}

#[test]
fn only_the_passphrase_opens() {
    let directory = tempfile::tempdir().expect("a directory of PAM services");
    declare_the_service(directory.path(), directory.path());
    let none = &directory.path().join("not-kept.json");

    let answer = |typed, config| answer(typed, config, directory.path());
    assert_eq!(answer(THE_PASSPHRASE, none), Some(OPENS.into()));
    assert_eq!(answer("wrong", none), Some(REFUSES.into()));
    assert_eq!(answer("", none), Some(REFUSES.into()));
}

/// A machine that lost its PAM service can open nothing.
#[test]
fn a_passphrase_that_cannot_be_checked_does_not_open() {
    let directory = tempfile::tempdir().expect("an empty directory");
    assert_eq!(
        answer(
            THE_PASSPHRASE,
            &directory.path().join("not-kept.json"),
            directory.path()
        ),
        Some(COULD_NOT_CHECK.into())
    );
}

/// A kept config that does not load still has the default service asked, so the
/// person can get in to fix it, with the passphrase alone.
#[test]
fn a_broken_config_leaves_the_default_service() {
    let directory = tempfile::tempdir().expect("a directory of PAM services");
    declare_the_service(directory.path(), directory.path());
    let config = directory.path().join("config.json");
    std::fs::write(&config, "not a config").expect("the config is written");

    let answer = |typed| answer(typed, &config, directory.path());
    assert_eq!(answer(THE_PASSPHRASE), Some(OPENS.into()));
    assert_eq!(answer("wrong"), Some(REFUSES.into()));
}
