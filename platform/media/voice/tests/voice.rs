//! `domicile-voice` as a shell runs it.

use std::process::{Command, Stdio};

#[test]
fn it_says_how_big_a_voice_it_does_not_have_is() {
    let home = tempfile::tempdir().expect("a directory");
    let ran = Command::new(env!("CARGO_BIN_EXE_domicile-voice"))
        .env("XDG_STATE_HOME", home.path())
        // Without it, a run that asked for the loudspeaker would fail.
        .env("PATH", home.path())
        .stdin(Stdio::null())
        .output()
        .expect("it runs");
    assert!(ran.status.success());
    assert_eq!(
        String::from_utf8_lossy(&ran.stdout),
        "{\"kind\":\"not_downloaded\",\"bytes\":131889583}\n"
    );
}
