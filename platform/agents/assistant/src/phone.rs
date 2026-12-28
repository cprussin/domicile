//! The microphone and the speakers, for a call: `domicile-voice --call`,
//! which has no network, as this program has no sound.

use std::io::{Read, Write};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};

use crate::Failure;

/// The user's end of a call. Both ways are raw sound: mono, 16-bit
/// little-endian, 24,000 samples a second. Dropping it turns the microphone
/// off.
pub struct Phone {
    /// What the microphone hears, less what the speakers play.
    pub hears: Box<dyn Read + Send>,
    /// What the speakers are to play.
    pub plays: Box<dyn Write + Send>,
    /// Kept for its end, which is the phone's.
    pub on: Box<dyn Send>,
}

/// Turns the microphone on.
pub type PickUp = Box<dyn Fn() -> Result<Phone, Failure> + Send + Sync>;

/// The desktop's own.
pub fn picked_up() -> Result<Phone, Failure> {
    let mut voice = Command::new("domicile-voice")
        .arg("--call")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .map_err(|why| Failure::Sound(format!("domicile-voice did not start: {why}")))?;
    let hears: ChildStdout = voice.stdout.take().expect("its stdout is piped");
    let plays: ChildStdin = voice.stdin.take().expect("its stdin is piped");
    Ok(Phone {
        hears: Box::new(hears),
        plays: Box::new(plays),
        on: Box::new(Program(voice)),
    })
}

struct Program(Child);

impl Drop for Program {
    fn drop(&mut self) {
        // It may have ended by itself.
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}
