//! How loud a sound source is, for a mixer's meters.
//!
//! `parec` cannot use the sound server's own peak detection, so it records
//! mono samples and each stretch's loudest is taken here. The samples go no
//! further: a page hears how loud a microphone is, never what it hears.

use std::io::{self, Read};
use std::process::{Child, ChildStdout, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;

use domicile_protocol::SoundSource;

/// Records from the sound server, on the compositor's `PATH`.
pub const PROGRAM: &str = "parec";

/// Samples a second: high enough to catch transients, low enough to run one
/// recording per device.
const RATE: usize = 1000;
/// Samples each peak is taken from, a twentieth of a second.
const STRETCH: usize = RATE / 20;
/// Bytes in one little-endian `f32` sample.
const SAMPLE: usize = size_of::<f32>();

/// The application every meter records as, for a mixer to leave out of its
/// list of applications recording.
const APPLICATION: &str = "com.domicile_desktop.meter";

/// Something a meter heard.
#[derive(Debug, PartialEq, Eq)]
pub enum Heard {
    /// The loudest sample of a stretch, from 0 to 1000.
    Peak(u16),
    /// The recording ended, saying this.
    Ended(String),
}

/// A running meter, which stops recording when it drops.
pub struct LoudnessMeter(Arc<Mutex<Child>>);

impl Drop for LoudnessMeter {
    fn drop(&mut self) {
        // Already exited is as good as killed. The meter's thread reaps it.
        let _ = self.0.lock().unwrap().kill();
    }
}

/// Runs `command`, a [`PROGRAM`], to tell `heard` how loud `source` is.
pub fn meter(
    mut command: Command,
    source: &SoundSource,
    mut heard: impl FnMut(Heard) + Send + 'static,
) -> io::Result<LoudnessMeter> {
    let mut child = command
        .arg(match source {
            SoundSource::Device { name } => format!("--device={name}"),
            SoundSource::Stream { index } => format!("--monitor-stream={index}"),
        })
        .args(["--raw", "--format=float32le", "--channels=1"])
        .arg(format!("--rate={RATE}"))
        .arg("--latency-msec=30")
        .arg(format!("--property=application.id={APPLICATION}"))
        // Or WirePlumber takes a meter on a Bluetooth headset's microphone for
        // a call, which turns its music to call quality.
        .arg("--property=stream.monitor=true")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    let samples = child.stdout.take().expect("a piped stdout");
    let mut said = child.stderr.take().expect("a piped stderr");
    let child = Arc::new(Mutex::new(child));
    let recording = child.clone();
    thread::spawn(move || {
        each_peak(samples, |peak| heard(Heard::Peak(peak)));
        // It records nothing more, whether it exited or only closed its
        // output.
        {
            let mut child = recording.lock().unwrap();
            let _ = child.kill();
            let _ = child.wait();
        }
        let mut message = Vec::new();
        let _ = said.read_to_end(&mut message);
        heard(Heard::Ended(
            String::from_utf8_lossy(&message).trim().to_owned(),
        ));
    });
    Ok(LoudnessMeter(child))
}

/// Tells `peak` the loudest of each [`STRETCH`] of `samples`, until they end.
fn each_peak(mut samples: ChildStdout, mut peak: impl FnMut(u16)) {
    let mut stretch = [0; STRETCH * SAMPLE];
    while samples.read_exact(&mut stretch).is_ok() {
        peak(loudest(&stretch));
    }
}

/// The loudest of the samples in `bytes`, clipped to full scale, in
/// thousandths of it.
fn loudest(bytes: &[u8]) -> u16 {
    let loudest = bytes
        .as_chunks::<SAMPLE>()
        .0
        .iter()
        .map(|sample| f32::from_le_bytes(*sample).abs())
        .fold(0.0, f32::max);
    (loudest.min(1.0) * 1000.0).round() as u16
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc::channel;
    use std::time::Duration;

    use super::*;

    fn bytes(samples: &[f32]) -> Vec<u8> {
        samples
            .iter()
            .flat_map(|sample| sample.to_le_bytes())
            .collect()
    }

    /// `sh` running `script`, which is given the recorder's arguments.
    fn recorder(script: &str) -> Command {
        let mut command = Command::new("sh");
        command.args(["-c", script, PROGRAM]);
        command
    }

    #[test]
    fn the_loudest_sample_counts_either_way_and_clips() {
        assert_eq!(loudest(&bytes(&[0.1, -0.25, 0.2])), 250);
        assert_eq!(loudest(&bytes(&[0.0; 3])), 0);
        assert_eq!(loudest(&bytes(&[-3.0])), 1000);
        assert_eq!(loudest(&bytes(&[f32::NAN, 0.5])), 500);
    }

    #[test]
    fn a_meter_tells_each_stretch_then_why_it_ended() {
        let (tell, heard) = channel();
        let _meter = meter(
            // Two stretches of silence.
            recorder("head -c 400 /dev/zero; echo \"no $1\" >&2; exit 1"),
            &SoundSource::Device { name: "mic".into() },
            move |said| tell.send(said).unwrap(),
        )
        .expect("a recording");
        let heard: Vec<Heard> = heard.iter().collect();
        assert_eq!(
            heard,
            [
                Heard::Peak(0),
                Heard::Peak(0),
                Heard::Ended("no --device=mic".into())
            ]
        );
    }

    #[test]
    fn dropping_a_meter_ends_its_recording() {
        let (tell, heard) = channel();
        let running = meter(
            recorder("exec sleep 1000"),
            &SoundSource::Stream { index: 3 },
            move |said| tell.send(said).unwrap(),
        )
        .expect("a recording");
        drop(running);
        assert_eq!(
            heard.recv_timeout(Duration::from_secs(10)),
            Ok(Heard::Ended(String::new()))
        );
    }
}
