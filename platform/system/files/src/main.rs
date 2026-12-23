//! Reads the app's requests from stdin and answers them on stdout. It ends
//! when the app closes its stdin. See this crate's library.

use std::io::{stdin, stdout};
use std::process::ExitCode;

use domicile_files::service::serve;

fn main() -> ExitCode {
    match serve(&mut stdin().lock(), &mut stdout()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            #[expect(clippy::print_stderr, reason = "the process's last words")]
            {
                eprintln!("domicile-files: {why}");
            }
            ExitCode::FAILURE
        }
    }
}
