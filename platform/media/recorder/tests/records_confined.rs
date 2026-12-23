//! A recording under the recorder's filter, which covers its whole process,
//! so this file holds one test.

use domicile_give_up::{give_up, Power};
use domicile_recorder::pipeline::{description, Sources};
use domicile_recorder::recording::{encoder, Recording};

#[test]
fn a_recording_starts_and_finishes_without_the_network_or_programs() {
    let dir = tempfile::tempdir().expect("a temporary directory");
    let file = dir.path().join("recording.webm");
    let sources = Sources {
        video: "videotestsrc num-buffers=30 ! video/x-raw,width=320,height=240 ! videoconvert"
            .into(),
        sound: Some("audiotestsrc num-buffers=30".into()),
        microphone: None,
    };
    let encoder = encoder().expect("GStreamer starts");

    give_up(&[Power::Network, Power::Programs]).expect("the kernel has seccomp");

    Recording::start(&description(&sources, encoder, &file))
        .expect("the recording starts")
        .stop()
        .expect("the recording finishes");
    assert!(file.metadata().expect("the file is there").len() > 0);
}
