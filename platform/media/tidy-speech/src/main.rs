//! `domicile-tidy-speech`: tidies each text on its stdin, and exits once that
//! closes, whatever it is at.

use std::io::{self, BufRead, Write};
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::thread;

use domicile_speech_files::S1_MINI;
use domicile_tidy_speech::message::{Message, Said};
use domicile_tidy_speech::s1_mini::S1Mini;
use domicile_xdg::base_dirs::process_env;

fn main() -> ExitCode {
    match tidy() {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            #[expect(
                clippy::print_stderr,
                reason = "whoever started the program reads why it failed there"
            )]
            {
                eprintln!("domicile-tidy-speech: {why}");
            }
            ExitCode::FAILURE
        }
    }
}

/// Something that happened.
enum Event {
    Said(String),
    /// Stdin closed: nobody waits for an answer.
    Closed,
    Tidied(Result<String, String>),
}

fn tidy() -> Result<(), String> {
    let model = S1_MINI
        .directory(&process_env)
        .ok_or("no HOME to find the tidying model in")?;
    if !S1_MINI.installed(&model) {
        let bytes = S1_MINI.bytes();
        return say(&Message::NotDownloaded { bytes });
    }
    say(&Message::Loading)?;
    let (happened, events) = channel();
    let texts = tidier(model, happened.clone());
    read(happened);
    for event in events {
        match event {
            // A tidier that ended has reported why, an event still to come.
            Event::Said(text) => drop(texts.send(text)),
            Event::Tidied(text) => say(&Message::Tidied { text: text? })?,
            Event::Closed => break,
        }
    }
    Ok(())
}

/// Reads the model at once, then tidies each text it is given.
fn tidier(model: PathBuf, happened: Sender<Event>) -> Sender<String> {
    let (texts, given): (Sender<String>, Receiver<String>) = channel();
    thread::spawn(move || {
        let model = match S1Mini::load(&model) {
            Ok(model) => model,
            Err(why) => return report(&happened, Event::Tidied(Err(why.to_string()))),
        };
        for text in given {
            let tidied = model.tidy(&text).map_err(|why| why.to_string());
            report(&happened, Event::Tidied(tidied));
        }
    });
    texts
}

/// Reports each text on stdin, and its end.
fn read(happened: Sender<Event>) {
    thread::spawn(move || {
        for line in io::stdin().lock().lines() {
            let line = line.expect("a text is a line of UTF-8");
            let Said { text } = serde_json::from_str(&line).expect("a text is a JSON object");
            report(&happened, Event::Said(text));
        }
        report(&happened, Event::Closed);
    });
}

/// Hands `event` to the main loop. Once that has ended the program is
/// exiting, and nothing is left to tell.
fn report(happened: &Sender<Event>, event: Event) {
    let _ = happened.send(event);
}

fn say(message: &Message) -> Result<(), String> {
    let mut stdout = io::stdout().lock();
    serde_json::to_writer(&mut stdout, message)
        .map_err(io::Error::from)
        .and_then(|()| stdout.write_all(b"\n"))
        .and_then(|()| stdout.flush())
        .map_err(|why| format!("stdout: {why}"))
}
