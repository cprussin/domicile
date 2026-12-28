//! `domicile-confine [options] -- <program> [<argument>]...`
//!
//! Runs a program that can reach only the system's own files and what the
//! options allow. Exits with 126 and says why on stderr when it cannot
//! confine or run it.

use std::process::ExitCode;

use domicile_confine::arguments::parsed;
use domicile_confine::run;

/// What a shell exits with for a program it found and could not run.
const NOT_RUN: u8 = 126;

#[allow(
    clippy::print_stderr,
    reason = "a command: what it says on stderr is for the program that ran it"
)]
fn main() -> ExitCode {
    let why = match parsed(std::env::args_os().skip(1)) {
        Ok(asked) => match run(&asked) {
            Ok(code) => return code,
            Err(why) => why.to_string(),
        },
        Err(why) => why,
    };
    eprintln!("domicile-confine: {why}");
    ExitCode::from(NOT_RUN)
}
