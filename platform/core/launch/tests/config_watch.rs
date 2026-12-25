//! Tests for the config watcher: one call per burst of edits, none for
//! installs.

use std::path::Path;
use std::sync::mpsc;
use std::time::Duration;

use domicile_launch::config_watch::{matters, watch};

/// Long enough for an editor's save, short enough that a test is quick.
const QUIET: Duration = Duration::from_millis(150);

/// How long to wait for a change before failing.
const PATIENCE: Duration = Duration::from_secs(5);

#[test]
fn an_edit_is_one_call_however_many_writes_it_takes() {
    let directory = tempfile::tempdir().expect("a directory");
    let (told, heard) = mpsc::channel();
    let _watching = watch(directory.path(), QUIET, move || {
        told.send(()).expect("the test is listening");
    })
    .expect("the directory can be watched");

    // An editor's save: a write, a rename over, a touch.
    std::fs::write(directory.path().join("domicile.tsx.tmp"), "a").unwrap();
    std::fs::rename(
        directory.path().join("domicile.tsx.tmp"),
        directory.path().join("domicile.tsx"),
    )
    .unwrap();
    std::fs::write(directory.path().join("mail.tsx"), "b").unwrap();

    heard.recv_timeout(PATIENCE).expect("the edit was heard");
    assert!(
        heard.recv_timeout(QUIET * 4).is_err(),
        "one burst is one call"
    );
}

#[test]
fn what_an_install_writes_is_not_an_edit() {
    let desk = Path::new("/home/me/.config/domicile");
    assert!(matters(desk, &desk.join("domicile.tsx")));
    assert!(matters(desk, &desk.join("bar/mail.tsx")));
    assert!(!matters(desk, &desk.join("node_modules/zod/index.js")));
    assert!(!matters(desk, &desk.join(".git/index")));
}

#[test]
fn an_install_is_not_heard() {
    let directory = tempfile::tempdir().expect("a directory");
    std::fs::create_dir(directory.path().join("node_modules")).unwrap();
    let (told, heard) = mpsc::channel();
    let _watching = watch(directory.path(), QUIET, move || {
        told.send(()).expect("the test is listening");
    })
    .expect("the directory can be watched");

    std::fs::write(directory.path().join("node_modules/zod.js"), "a").unwrap();

    assert!(heard.recv_timeout(QUIET * 4).is_err());
}

/// Where home-manager and a dotfiles folder keep the files they link in.
#[test]
fn an_edit_to_the_file_a_linked_config_leads_to_is_heard() {
    let root = tempfile::tempdir().expect("a directory");
    let config = root.path().join("config");
    let (old, new) = (root.path().join("old"), root.path().join("new"));
    for directory in [&config, &old, &new] {
        std::fs::create_dir(directory).unwrap();
    }
    std::fs::write(old.join("domicile.tsx"), "a").unwrap();
    std::fs::write(new.join("domicile.tsx"), "a").unwrap();
    std::os::unix::fs::symlink(old.join("domicile.tsx"), config.join("domicile.tsx")).unwrap();
    let (told, heard) = mpsc::channel();
    let _watching = watch(&config, QUIET, move || {
        told.send(()).expect("the test is listening");
    })
    .expect("the directory can be watched");

    std::fs::write(old.join("domicile.tsx"), "b").unwrap();
    heard.recv_timeout(PATIENCE).expect("the edit was heard");

    // Another file beside it is not the config's.
    std::fs::write(old.join("notes.md"), "a").unwrap();
    assert!(heard.recv_timeout(QUIET * 4).is_err());

    // The link moves, and is followed there.
    std::os::unix::fs::symlink(new.join("domicile.tsx"), config.join("next")).unwrap();
    std::fs::rename(config.join("next"), config.join("domicile.tsx")).unwrap();
    heard
        .recv_timeout(PATIENCE)
        .expect("the new link was heard");
    std::fs::write(new.join("domicile.tsx"), "b").unwrap();
    heard
        .recv_timeout(PATIENCE)
        .expect("an edit where it leads now was heard");
}
