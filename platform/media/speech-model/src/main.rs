//! `domicile-speech-model`: downloads the speech model, or with `voice` the
//! model that reads aloud, and exits once it is here. Each line of stdout is a
//! JSON object; a failure is a line of stderr. It stops when its stdin closes,
//! and the next run goes on from there.

use std::io::{self, Read, Write};
use std::path::Path;
use std::process::ExitCode;
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::thread;
use std::time::Duration;

use domicile_speech::model_files::{bytes, directory, ModelFile};
use domicile_speech_model::curl;
use domicile_speech_model::install::{held, install};
use domicile_speech_model::sources::{Model, SPEECH, VOICE};
use domicile_xdg::base_dirs::process_env;
use serde::Serialize;
use thiserror::Error;

/// How often a download says how far it is.
const SAYS_EVERY: Duration = Duration::from_millis(250);

/// How far the download is, as the program's stdout says it.
#[derive(Serialize)]
struct Progress {
    held: u64,
    bytes: u64,
}

/// Why a file was not fetched.
#[derive(Debug, Error)]
enum Unfetched {
    #[error("curl: {0}")]
    Curl(#[from] io::Error),
    /// `curl` says why on stderr itself.
    #[error("{0} did not download")]
    Failed(&'static str),
    #[error("stopped")]
    Stopped,
}

fn main() -> ExitCode {
    match download() {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            #[expect(
                clippy::print_stderr,
                reason = "whoever started the program reads why it failed there"
            )]
            {
                eprintln!("domicile-speech-model: {why}");
            }
            ExitCode::FAILURE
        }
    }
}

fn download() -> Result<(), String> {
    let model = asked(std::env::args().nth(1).as_deref())?;
    let kept = directory(model.name, &process_env).ok_or("no HOME to keep the model in")?;
    let stop = stdin_closes();
    for source in model.sources {
        install(&kept, source.files, |file, to| {
            fetch(source.from, file, to, &stop, || say(&kept, model.files))
        })
        .map_err(|why| why.to_string())?;
    }
    Ok(())
}

/// The model the program's argument names.
fn asked(argument: Option<&str>) -> Result<Model, String> {
    match argument {
        None => Ok(SPEECH),
        Some("voice") => Ok(VOICE),
        Some(other) => Err(format!("{other:?} is not a model: voice, or nothing")),
    }
}

/// Fetches `file`, calling `say` meanwhile.
fn fetch(
    from: &str,
    file: &ModelFile,
    to: &Path,
    stop: &Receiver<()>,
    say: impl Fn() -> io::Result<()>,
) -> Result<(), Unfetched> {
    let mut curl = curl::fetch(from, file, to)?;
    loop {
        say()?;
        if let Some(ended) = curl.ended()? {
            return if ended.success() {
                Ok(())
            } else {
                Err(Unfetched::Failed(file.name))
            };
        }
        match stop.recv_timeout(SAYS_EVERY) {
            Err(RecvTimeoutError::Timeout) => {}
            Ok(()) | Err(RecvTimeoutError::Disconnected) => {
                return Err(Unfetched::Stopped);
            }
        }
    }
}

/// Disconnects when stdin closes.
fn stdin_closes() -> Receiver<()> {
    let (open, closes) = channel();
    thread::spawn(move || {
        let _open = open;
        io::stdin()
            .lock()
            .read_to_end(&mut Vec::new())
            .expect("stdin can be read to its end");
    });
    closes
}

/// Says how much of the model `files` make up is `kept`.
fn say(kept: &Path, files: &[ModelFile]) -> io::Result<()> {
    let progress = Progress {
        held: held(kept, files)?,
        bytes: bytes(files),
    };
    let mut stdout = io::stdout().lock();
    serde_json::to_writer(&mut stdout, &progress)?;
    stdout.write_all(b"\n")?;
    stdout.flush()
}
