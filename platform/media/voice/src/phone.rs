//! The sound of a call: what the other end says goes to the speakers, and what
//! the microphone hears comes back without it. Whoever started the program
//! has the other end, so this one needs no network.
//!
//! Both ways are bytes of raw sound: mono, 16-bit little-endian, 24,000
//! samples a second.

use std::io::{self, Read, Write};
use std::sync::mpsc::{channel, Sender};
use std::thread;

use domicile_speech::echo::Echo;
use domicile_speech::microphone::{From, Recording, Samples};

use crate::loudspeaker::{Loudspeaker, RATE};

/// The bytes in a sample of the call's.
const BYTES: usize = size_of::<i16>();

/// What the desktop calls whoever listens.
const NAME: &str = "Assistant";

/// Something the main loop acts on.
enum Event {
    /// The microphone heard samples.
    Heard(Vec<f32>),
    /// The speakers played samples.
    Played(Vec<f32>),
    /// The call is over, or why it broke.
    Over(Result<(), String>),
}

/// Plays what `said` holds and writes what the microphone hears to `heard`,
/// until either ends.
pub fn call(said: impl Read + Send + 'static, mut heard: impl Write) -> Result<(), String> {
    let on = |from| {
        Recording::as_named(from, RATE as usize, NAME)
            .map_err(|why| format!("parec did not start: {why}"))
    };
    let (loudspeaker, mut sound) =
        Loudspeaker::on().map_err(|why| format!("pacat did not start: {why}"))?;
    let (microphone, hears) = on(From::Microphone)?;
    let (speakers, plays) = on(From::Speakers)?;

    let (happened, events) = channel();
    record(hears, Event::Heard, happened.clone());
    record(plays, Event::Played, happened.clone());
    thread::spawn(move || {
        let over = samples(said, |samples| sound.play(samples));
        // The main loop may have returned.
        let _ = happened.send(Event::Over(over.map_err(|why| format!("the call: {why}"))));
    });

    let mut echo = Echo::at(RATE as usize);
    let over = loop {
        match events.recv().expect("each thread reports its end") {
            Event::Played(samples) => echo.play(&samples),
            Event::Heard(samples) => {
                let bytes = bytes(&echo.hear(&samples).clean);
                let written = heard.write_all(&bytes).and_then(|()| heard.flush());
                match written {
                    Ok(()) => {}
                    Err(why) if why.kind() == io::ErrorKind::BrokenPipe => break Ok(()),
                    Err(why) => break Err(format!("stdout: {why}")),
                }
            }
            Event::Over(over) => break over,
        }
    };
    drop((loudspeaker, microphone, speakers));
    over
}

/// Reports each part of `sound` as `event`. Its end breaks the call: without
/// what the speakers play, the other end would hear itself.
fn record(
    sound: Samples<impl Read + Send + 'static>,
    event: fn(Vec<f32>) -> Event,
    happened: Sender<Event>,
) {
    thread::spawn(move || {
        for read in sound {
            match read {
                Ok(samples) => {
                    if happened.send(event(samples)).is_err() {
                        return;
                    }
                }
                Err(why) => {
                    let _ = happened.send(Event::Over(Err(format!("parec: {why}"))));
                    return;
                }
            }
        }
        let _ = happened.send(Event::Over(Err("parec ended early".into())));
    });
}

/// Gives `play` each part of the call's sound in `from`, until its end.
fn samples(mut from: impl Read, mut play: impl FnMut(&[f32]) -> io::Result<()>) -> io::Result<()> {
    let mut read = [0; 4096];
    let mut part = Vec::new();
    loop {
        let count = from.read(&mut read)?;
        if count == 0 {
            return Ok(());
        }
        part.extend_from_slice(&read[..count]);
        let whole: Vec<u8> = part.drain(..part.len() / BYTES * BYTES).collect();
        let (samples, _) = whole.as_chunks();
        let samples: Vec<f32> = samples
            .iter()
            .map(|sample| f32::from(i16::from_le_bytes(*sample)) / 32768.0)
            .collect();
        play(&samples)?;
    }
}

/// `samples` as the call has them.
fn bytes(samples: &[f32]) -> Vec<u8> {
    samples
        .iter()
        .flat_map(|sample| ((sample * 32768.0) as i16).to_le_bytes())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sound_is_the_same_both_ways() {
        let sent: Vec<u8> = [0_i16, 1, -1, 12_345, i16::MAX, i16::MIN]
            .iter()
            .flat_map(|sample| sample.to_le_bytes())
            .collect();
        let mut played = Vec::new();
        samples(sent.as_slice(), |samples| {
            played.extend_from_slice(samples);
            Ok(())
        })
        .expect("bytes in memory are read");
        assert_eq!(bytes(&played), sent);
    }

    #[test]
    fn sound_louder_than_full_is_cut_off() {
        assert_eq!(bytes(&[1.5, -1.5]), [255, 127, 0, 128]);
    }
}
