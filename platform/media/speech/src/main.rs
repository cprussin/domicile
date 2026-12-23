//! `domicile-speech`: one dictation. It records the microphone from its start
//! until it is told to stop, says what it heard, and exits.

use std::io::{self, BufRead, Write};
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::thread;

use domicile_speech::listening::{Act, Event, Listening, Manner};
use domicile_speech::message::{Command, Message};
use domicile_speech::microphone::{Microphone, Samples};
use domicile_speech::model_files::{bytes, directory, installed, FILES, MODEL};
use domicile_speech::parakeet::Parakeet;
use domicile_xdg::base_dirs::process_env;

fn main() -> ExitCode {
    match dictate() {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            #[expect(
                clippy::print_stderr,
                reason = "whoever started the program reads why it failed there"
            )]
            {
                eprintln!("domicile-speech: {why}");
            }
            ExitCode::FAILURE
        }
    }
}

fn dictate() -> Result<(), String> {
    let manner = Manner::read(std::env::args().skip(1)).map_err(|why| why.to_string())?;
    let model = directory(MODEL, &process_env).ok_or("no HOME to find the speech model in")?;
    if !installed(&model, &FILES) {
        let bytes = bytes(&FILES);
        return say(&Message::NotDownloaded { bytes }).map_err(|why| format!("stdout: {why}"));
    }

    let (happened, events) = channel();
    let (mut microphone, samples) =
        Microphone::on().map_err(|why| format!("parec did not start: {why}"))?;
    let pieces = transcriber(model, happened.clone());
    hear(samples, happened.clone());
    obey(happened);

    let mut listening = Listening::new(manner);
    loop {
        let event = events.recv().expect("stdin's thread reports its end");
        for act in listening.on(event) {
            match act {
                Act::Say(message) => say(&message).map_err(|why| format!("stdout: {why}"))?,
                Act::TurnMicrophoneOff => microphone
                    .off()
                    .map_err(|why| format!("the microphone stayed on: {why}"))?,
                // A transcriber that ended has reported why, which is an
                // event still to come.
                Act::Transcribe(piece) => drop(pieces.send(Work::Piece(piece))),
                Act::Glimpse(piece) => drop(pieces.send(Work::Glimpse(piece))),
                Act::Exit(result) => return result,
            }
        }
    }
}

/// What to transcribe.
enum Work {
    Piece(Vec<f32>),
    /// A piece so far.
    Glimpse(Vec<f32>),
}

/// Reads the model while the speaker speaks, then transcribes each piece.
fn transcriber(model: PathBuf, happened: Sender<Event>) -> Sender<Work> {
    let (pieces, given): (Sender<Work>, Receiver<Work>) = channel();
    thread::spawn(move || {
        let parakeet = match Parakeet::load(&model) {
            Ok(parakeet) => parakeet,
            Err(why) => return report(&happened, Event::Transcribed(Err(why.to_string()))),
        };
        for piece in given {
            let text =
                |samples: &[f32]| parakeet.transcribe(samples).map_err(|why| why.to_string());
            let done = match piece {
                Work::Piece(piece) => Event::Transcribed(text(&piece)),
                Work::Glimpse(piece) => Event::Glimpsed(text(&piece)),
            };
            report(&happened, done);
        }
    });
    pieces
}

/// Reports what the microphone hears until it is off.
fn hear(samples: Samples<impl io::Read + Send + 'static>, happened: Sender<Event>) {
    thread::spawn(move || {
        for read in samples {
            match read {
                Ok(heard) => report(&happened, Event::Heard(heard)),
                Err(why) => {
                    return report(&happened, Event::MicrophoneOff(Some(why.to_string())));
                }
            }
        }
        report(&happened, Event::MicrophoneOff(None));
    });
}

/// Reports each command on stdin, and its end as a cancel.
fn obey(happened: Sender<Event>) {
    thread::spawn(move || {
        for line in io::stdin().lock().lines() {
            let line = line.expect("a command is a line of UTF-8");
            let command = line.parse().unwrap_or_else(|why| panic!("{why}"));
            report(&happened, Event::Told(command));
        }
        report(&happened, Event::Told(Command::Cancel));
    });
}

/// Hands `event` to the main loop. Once that has ended the program is
/// exiting, and nothing is left to tell.
fn report(happened: &Sender<Event>, event: Event) {
    let _ = happened.send(event);
}

fn say(message: &Message) -> io::Result<()> {
    let mut stdout = io::stdout().lock();
    serde_json::to_writer(&mut stdout, message)?;
    stdout.write_all(b"\n")?;
    stdout.flush()
}
