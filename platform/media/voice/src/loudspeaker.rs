//! The default output, through PulseAudio's `pacat` (PipeWire answers it too),
//! so that going quiet is ending that program and the desktop's sound panel
//! names who is talking.

use std::io::{self, Write};
use std::process::{Child, ChildStdin, Command, ExitStatus, Stdio};

/// The samples in a second, as the model makes them and a call has them.
pub const RATE: u32 = 24_000;

/// What `pacat` is told of the sound: this crate's samples, played soon after
/// they are written.
fn arguments() -> [String; 8] {
    [
        "--playback".into(),
        "--raw".into(),
        "--format=float32le".into(),
        format!("--rate={RATE}"),
        "--channels=1".into(),
        "--latency-msec=100".into(),
        "--client-name=Assistant".into(),
        "--stream-name=Assistant".into(),
    ]
}

/// The output, on until it is dropped or has played all it was given.
pub struct Loudspeaker(Child);

/// Where the samples to play go. Dropping it says there are no more.
pub struct Sound(ChildStdin);

impl Loudspeaker {
    pub fn on() -> io::Result<(Self, Sound)> {
        let mut pacat = Command::new("pacat")
            .args(arguments())
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .spawn()?;
        let sound = pacat.stdin.take().expect("its stdin is piped");
        Ok((Self(pacat), Sound(sound)))
    }

    /// How it ended, once it has played everything.
    pub fn ended(&mut self) -> io::Result<Option<ExitStatus>> {
        self.0.try_wait()
    }
}

impl Drop for Loudspeaker {
    fn drop(&mut self) {
        self.0
            .kill()
            .and_then(|()| self.0.wait())
            .expect("pacat ends when it is killed");
    }
}

impl Sound {
    /// Plays `samples` after those before them, once there is room.
    pub fn play(&mut self, samples: &[f32]) -> io::Result<()> {
        let bytes: Vec<u8> = samples
            .iter()
            .flat_map(|sample| sample.to_le_bytes())
            .collect();
        self.0.write_all(&bytes)
    }
}
