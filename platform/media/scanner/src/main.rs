//! Reads the app's requests from stdin and answers them on stdout. It ends
//! when the app closes its stdin, stopping any scan. See this crate's
//! library.

use std::fs::File;
use std::io::{stderr, stdin, stdout, Error, ErrorKind};
use std::os::fd::AsFd as _;
use std::process::ExitCode;
use std::sync::mpsc::channel;

use domicile_control::framed_json::{read_message, write_message};
use domicile_scanner::folder::Folder;
use domicile_scanner::service::{serve, Asked, Said};
use domicile_xdg::base_dirs::{domicile_state, process_env};
use serde_json::Value;

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            #[expect(clippy::print_stderr, reason = "the process's last words")]
            {
                eprintln!("domicile-scanner: {why}");
            }
            ExitCode::FAILURE
        }
    }
}

fn run() -> std::io::Result<()> {
    let state = domicile_state(&process_env)
        .ok_or_else(|| Error::new(ErrorKind::NotFound, "HOME is not set to a folder"))?;
    let folder = Folder::new(&state.join("scanner"))?;

    // Drivers print to stdout, which would break the messages, so that goes
    // to stderr and the messages keep the app's end.
    let mut output = File::from(stdout().as_fd().try_clone_to_owned()?);
    rustix::stdio::dup2_stdout(stderr())?;

    let (asks, asked) = channel();
    let reading = std::thread::spawn(move || -> std::io::Result<()> {
        let mut input = stdin().lock();
        while let Some(message) = read_message(&mut input)? {
            // No one to ask once the service has ended.
            if asks.send(read(message)).is_err() {
                break;
            }
        }
        Ok(())
    });
    serve(asked, folder, &mut |said| {
        write_message(&mut output, &message(said))
    })?;
    // The service ends only after the reader does.
    reading.join().expect("reading does not panic")
}

fn read(message: Value) -> Asked {
    Asked {
        // A message without an id cannot be answered to anyone; the app's
        // own ids start at 1.
        id: message["id"].as_u64().unwrap_or(0),
        request: serde_json::from_value(message).map_err(|why| why.to_string()),
    }
}

fn message(said: Said) -> Value {
    match said {
        Said::Reply { id, reply } => {
            let mut message = serde_json::to_value(reply).expect("a reply is JSON");
            message["id"] = id.into();
            message
        }
        Said::Event(event) => serde_json::to_value(event).expect("an event is JSON"),
    }
}
