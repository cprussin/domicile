//! `domicile-speech-models`: downloads the models dictation runs that are
//! missing, and exits once they are here. Each line of stdout is a JSON object; a failure is a line of stderr.
//! It stops when its stdin closes, and the next run goes on from there.

use std::env;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::thread;
use std::time::Duration;

use domicile_speech_files::{Model, ModelFile, PARAKEET, S1_MINI};
use domicile_speech_models::curl;
use domicile_speech_models::install::{held, install};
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
                eprintln!("domicile-speech-models: {why}");
            }
            ExitCode::FAILURE
        }
    }
}

/// Fetches the models that are missing, one after the other.
fn download() -> Result<(), String> {
    let missing = missing(&asked()?)?;
    let stop = stdin_closes();
    for Missing {
        model,
        directory,
        from,
    } in &missing
    {
        install(directory, model.files, |file, to| {
            fetch(from, file, to, &missing, &stop)
        })
        .map_err(|why| why.to_string())?;
    }
    Ok(())
}

/// The models to have: both, or with `--without-tidying` only the one that
/// turns speech into text.
fn asked() -> Result<Vec<(Model, &'static str)>, String> {
    let options: Vec<String> = env::args().skip(1).collect();
    match options.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        [] => Ok(vec![(PARAKEET, curl::PARAKEET), (S1_MINI, curl::S1_MINI)]),
        ["--without-tidying"] => Ok(vec![(PARAKEET, curl::PARAKEET)]),
        _ => Err("usage: domicile-speech-models [--without-tidying]".into()),
    }
}

/// A model that is not here, or not all of it.
struct Missing {
    model: Model,
    /// Where it goes.
    directory: PathBuf,
    /// The address its files are under.
    from: &'static str,
}

fn missing(asked: &[(Model, &'static str)]) -> Result<Vec<Missing>, String> {
    asked
        .iter()
        .map(|&(model, from)| {
            let directory = model
                .directory(&process_env)
                .ok_or("no HOME to keep the speech models in")?;
            Ok(Missing { model, directory, from })
        })
        .filter(|found| !matches!(found, Ok(Missing { model, directory, .. }) if model.installed(directory)))
        .collect()
}

/// Fetches `file`, saying how far `missing` are meanwhile.
fn fetch(
    from: &str,
    file: &ModelFile,
    to: &Path,
    missing: &[Missing],
    stop: &Receiver<()>,
) -> Result<(), Unfetched> {
    let mut curl = curl::fetch(from, file, to)?;
    loop {
        say(missing)?;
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

/// Says how much of `missing` is here.
fn say(missing: &[Missing]) -> io::Result<()> {
    let held = missing
        .iter()
        .map(
            |Missing {
                 model, directory, ..
             }| held(directory, model.files),
        )
        .sum::<io::Result<u64>>()?;
    let bytes = missing.iter().map(|missing| missing.model.bytes()).sum();
    let mut stdout = io::stdout().lock();
    serde_json::to_writer(&mut stdout, &Progress { held, bytes })?;
    stdout.write_all(b"\n")?;
    stdout.flush()
}
