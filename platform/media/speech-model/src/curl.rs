//! Fetches one of the model's files with `curl`.

use std::io;
use std::path::Path;
use std::process::{Child, Command, ExitStatus, Stdio};

use domicile_speech::model_files::ModelFile;

/// A running `curl`, which ends when this is dropped.
pub struct Curl(Child);

impl Curl {
    /// How it ended, once it has.
    pub fn ended(&mut self) -> io::Result<Option<ExitStatus>> {
        self.0.try_wait()
    }
}

impl Drop for Curl {
    fn drop(&mut self) {
        self.0
            .kill()
            .and_then(|()| self.0.wait())
            .expect("curl ends when it is killed");
    }
}

/// Starts adding the rest of `file`, which is under `from`, to `to`.
pub fn fetch(from: &str, file: &ModelFile, to: &Path) -> io::Result<Curl> {
    Command::new("curl")
        // First, or it is not heeded: the user's `.curlrc` can turn off TLS
        // checks.
        .arg("--disable")
        .args(["--fail", "--silent", "--show-error"])
        // A server can't fill the disk.
        .args(["--max-filesize", &file.bytes.to_string()])
        // Hugging Face redirects to the server that holds the file.
        .args(["--location", "--proto", "=https"])
        .args(["--connect-timeout", "20"])
        // A download that stands still for half a minute has failed.
        .args(["--speed-limit", "1", "--speed-time", "30"])
        .args(["--continue-at", "-", "--output"])
        .arg(to)
        .arg(format!("{from}/{}", file.name))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .spawn()
        .map(Curl)
}
