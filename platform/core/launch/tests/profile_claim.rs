//! Which profile a desktop takes while others are running.

use std::os::unix::fs::symlink;
use std::os::unix::net::UnixListener;
use std::path::Path;

use domicile_launch::profile_claim::claim;

#[test]
fn the_first_desktop_takes_the_kept_profile() {
    let state = tempfile::tempdir().expect("a directory");
    // The state home does not exist yet, as on a first run.
    let kept = state.path().join("domicile").join("profile");

    assert_eq!(claim(&kept).expect("it is claimed").path, kept);
}

#[test]
fn a_desktop_beside_a_running_one_takes_the_next_profile() {
    let state = tempfile::tempdir().expect("a directory");
    let kept = state.path().join("profile");

    let first = claim(&kept).expect("it is claimed");
    let second = claim(&kept).expect("it is claimed");
    let third = claim(&kept).expect("it is claimed");

    assert_eq!(first.path, kept);
    assert_eq!(second.path, state.path().join("profile-2"));
    assert_eq!(third.path, state.path().join("profile-3"));
}

#[test]
fn a_profile_a_desktop_let_go_of_is_taken_again() {
    let state = tempfile::tempdir().expect("a directory");
    let kept = state.path().join("profile");

    drop(claim(&kept).expect("it is claimed"));

    assert_eq!(claim(&kept).expect("it is claimed").path, kept);
}

/// Leaves `profile` as Chromium does while it runs: a lock naming its process,
/// and a link to its socket.
fn in_use(profile: &Path, socket: &Path) {
    std::fs::create_dir_all(profile).expect("the profile");
    symlink("host-1234", profile.join("SingletonLock")).expect("the lock");
    symlink(socket, profile.join("SingletonSocket")).expect("the link");
}

/// Whether Chromium's lock is there. It links to no file, so `exists` is no.
fn locked(profile: &Path) -> bool {
    profile.join("SingletonLock").is_symlink()
}

#[test]
fn a_dead_engines_lock_is_taken_off_the_profile() {
    let state = tempfile::tempdir().expect("a directory");
    let kept = state.path().join("profile");
    let socket = state.path().join("socket");

    // A reboot empties the directory the socket was in.
    in_use(&kept, &socket);
    drop(claim(&kept).expect("it is claimed"));
    assert!(!locked(&kept));

    // A crash leaves a socket no one listens on.
    std::fs::remove_dir_all(&kept).expect("the profile goes");
    drop(UnixListener::bind(&socket).expect("a socket"));
    in_use(&kept, &socket);
    drop(claim(&kept).expect("it is claimed"));
    assert!(!locked(&kept));
}

#[test]
fn an_engine_that_still_answers_keeps_its_lock() {
    let state = tempfile::tempdir().expect("a directory");
    let kept = state.path().join("profile");
    let socket = state.path().join("socket");
    let _answers = UnixListener::bind(&socket).expect("a socket");
    in_use(&kept, &socket);

    let _claimed = claim(&kept).expect("it is claimed");

    assert!(locked(&kept));
}
