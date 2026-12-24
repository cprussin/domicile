//! Reads the app's requests from stdin and answers them on stdout. It ends
//! when the app closes its stdin. See this crate's library.
//!
//! With `--pdf-words` it prints the words of the PDF on stdin instead: the
//! service starts itself so for each PDF it searches.

use std::env::args_os;
use std::io::{stdin, stdout, Error, ErrorKind};
use std::process::ExitCode;

use domicile_files::pdf::{print_words, words_apart, PDF_WORDS};
use domicile_files::service::{serve, Desk};
use domicile_xdg::base_dirs::{home, process_env, BaseDir};
use domicile_xdg::opening::Places;

fn main() -> ExitCode {
    match run() {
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

fn run() -> std::io::Result<()> {
    if args_os()
        .nth(1)
        .is_some_and(|argument| argument == PDF_WORDS)
    {
        return print_words(&mut stdin().lock(), &mut stdout());
    }
    let folder = |of| {
        home(of, &process_env)
            .ok_or_else(|| Error::new(ErrorKind::NotFound, "HOME is not set to a folder"))
    };
    let desk = Desk {
        home_trash: folder(BaseDir::Data)?.join("Trash"),
        pdf_words: words_apart,
        places: Places::of_this_process(),
        thumbnails: folder(BaseDir::Cache)?.join("thumbnails"),
    };
    serve(&desk, &mut stdin().lock(), &mut stdout())
}
