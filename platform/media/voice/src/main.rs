//! `domicile-voice`: reads aloud each text it is told to, and exits once all
//! of it is said, or at once when its stdin closes. `domicile-voice --call` is
//! the sound of a call instead ([`domicile_voice::phone`]).

use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::thread;
use std::time::Duration;

use domicile_speech::model_files::{bytes, directory, installed};
use domicile_voice::breaths::breaths;
use domicile_voice::loudspeaker::{Loudspeaker, Sound};
use domicile_voice::message::{Command, Message};
use domicile_voice::model_files::{FILES, MODEL};
use domicile_voice::moments::{moments, normal, WIDTH};
use domicile_voice::phone;
use domicile_voice::pocket::{Broken, Decoder, Pocket};
use domicile_xdg::base_dirs::process_env;

/// How often it looks whether the last of the sound was played.
const LOOKS_EVERY: Duration = Duration::from_millis(20);

/// Something the main loop acts on.
enum Event {
    Told(Command),
    /// Stdin closed.
    LetGo,
    /// The first sound was played.
    Speaking,
    /// Every sound was handed to the output, or why not.
    Said(Result<(), String>),
}

/// What is decoded, in order.
enum Moment {
    /// The next moments start a text.
    First,
    Next([f32; WIDTH]),
}

fn main() -> ExitCode {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let done = match arguments.as_slice() {
        [] => speak(),
        [call] if call == "--call" => phone::call(io::stdin(), io::stdout()),
        _ => Err("its only option is --call".into()),
    };
    match done {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            #[expect(
                clippy::print_stderr,
                reason = "whoever started the program reads why it failed there"
            )]
            {
                eprintln!("domicile-voice: {why}");
            }
            ExitCode::FAILURE
        }
    }
}

fn speak() -> Result<(), String> {
    let model = directory(MODEL, &process_env).ok_or("no HOME to find the voice model in")?;
    if !installed(&model, &FILES) {
        return say(&Message::NotDownloaded {
            bytes: bytes(&FILES),
        });
    }

    let (happened, events) = channel();
    let (mut loudspeaker, sound) =
        Loudspeaker::on().map_err(|why| format!("pacat did not start: {why}"))?;
    let mut texts = Some(voice(model, sound, happened.clone()));
    obey(happened);

    // Returning ends the threads and the sound with the program.
    let mut said = false;
    loop {
        match events.recv_timeout(LOOKS_EVERY) {
            Ok(Event::Told(Command::Say(text))) => {
                let texts = texts.as_ref().ok_or("told to say more after its end")?;
                // A voice that ended has said why, which is still to come.
                let _ = texts.send(text);
            }
            Ok(Event::Told(Command::End)) => texts = None,
            Ok(Event::LetGo) => return Ok(()),
            Ok(Event::Speaking) => say(&Message::Speaking)?,
            Ok(Event::Said(result)) => {
                result?;
                said = true;
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => {
                unreachable!("stdin's thread reports its end first")
            }
        }
        let ended = loudspeaker.ended().map_err(|why| format!("pacat: {why}"))?;
        match ended {
            Some(status) if !status.success() => return Err(format!("pacat ended: {status}")),
            Some(_) if said => return Ok(()),
            _ => {}
        }
    }
}

/// Says each text it is sent. Moments are made on one thread and decoded on
/// another, since neither alone keeps far ahead of the sound.
fn voice(model: PathBuf, sound: Sound, happened: Sender<Event>) -> Sender<String> {
    let (texts, given) = channel();
    let (made, moments) = channel();
    let decoder = {
        let (model, happened) = (model.clone(), happened.clone());
        thread::spawn(move || play(&model, &moments, sound, &happened))
    };
    thread::spawn(move || {
        let result = make(&model, &given, made).map_err(|why| why.to_string());
        let played = decoder.join().unwrap_or_else(|_| {
            // Its panic is on stderr.
            Err("the decoder ended early".to_string())
        });
        // The main loop may have returned.
        let _ = happened.send(Event::Said(result.and(played)));
    });
    texts
}

/// Makes the moments of each of `texts`.
fn make(model: &Path, texts: &Receiver<String>, made: Sender<Moment>) -> Result<(), Broken> {
    let pocket = Pocket::load(model)?;
    let mut random = fastrand::Rng::new();
    let mut noise = || normal(|| random.f32());
    for text in texts {
        for breath in breaths(&text, |part| pocket.tokens.of(part).len()) {
            let tokens = pocket.tokens.of(&breath);
            let words = breath.split(' ').count();
            // A decoder that ended says why, so making more is all there is to
            // stop.
            let mut heard = made.send(Moment::First).is_ok();
            if heard {
                moments(
                    &mut pocket.read(&tokens)?,
                    words,
                    tokens.len(),
                    &mut noise,
                    |moment| {
                        heard = made.send(Moment::Next(moment)).is_ok();
                        heard
                    },
                )?;
            }
        }
    }
    Ok(())
}

/// Decodes and plays `moments`.
fn play(
    model: &Path,
    moments: &Receiver<Moment>,
    mut sound: Sound,
    happened: &Sender<Event>,
) -> Result<(), String> {
    let decoder = Decoder::load(model).map_err(|why| why.to_string())?;
    let mut states = decoder.fresh();
    let mut quiet = true;
    for moment in moments {
        match moment {
            Moment::First => states = decoder.fresh(),
            Moment::Next(moment) => {
                let samples = decoder
                    .decode(moment, &mut states)
                    .map_err(|why| why.to_string())?;
                sound
                    .play(&samples)
                    .map_err(|why| format!("pacat took no more sound: {why}"))?;
                if quiet {
                    quiet = false;
                    let _ = happened.send(Event::Speaking);
                }
            }
        }
    }
    Ok(())
}

/// Reports each command on stdin, and its end.
fn obey(happened: Sender<Event>) {
    thread::spawn(move || {
        for line in io::stdin().lock().lines() {
            let line = line.expect("a command is a line of UTF-8");
            let command = line.parse().unwrap_or_else(|why| panic!("{why}"));
            if happened.send(Event::Told(command)).is_err() {
                return;
            }
        }
        let _ = happened.send(Event::LetGo);
    });
}

fn say(message: &Message) -> Result<(), String> {
    let line = serde_json::to_string(message).expect("a message is JSON");
    writeln!(io::stdout().lock(), "{line}").map_err(|why| format!("stdout: {why}"))
}
