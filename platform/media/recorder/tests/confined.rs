//! The recorder records without the network or starting programs.

use std::os::unix::net::UnixListener;
use std::process::{Command, Stdio};

/// How many system call filters are on process `pid`.
fn filters_on(pid: u32) -> u32 {
    let status = std::fs::read_to_string(format!("/proc/{pid}/status")).expect("it runs");
    status
        .lines()
        .find_map(|line| line.strip_prefix("Seccomp_filters:"))
        .expect("the kernel says how many")
        .trim()
        .parse()
        .expect("a number")
}

/// A PipeWire that never answers holds the recorder where it starts to
/// record.
#[test]
fn the_filter_is_on_before_it_connects_to_pipewire() {
    let dir = tempfile::tempdir().expect("a temporary directory");
    let socket = dir.path().join("pipewire");
    let pipewire = UnixListener::bind(&socket).expect("the socket is bound");
    let mut recorder = Command::new(env!("CARGO_BIN_EXE_domicile-recorder"))
        .args(["--video", "1"])
        .arg(dir.path().join("recording.webm"))
        .env("PIPEWIRE_REMOTE", &socket)
        .stdin(Stdio::piped())
        .spawn()
        .expect("the recorder starts");

    let _connection = pipewire.accept().expect("the recorder connects");
    let filters = filters_on(recorder.id());
    recorder.kill().expect("the recorder is stopped");
    recorder.wait().expect("the recorder ends");

    // Its own, on top of any this test runs under, such as a container's.
    assert_eq!(filters, filters_on(std::process::id()) + 1);
}
