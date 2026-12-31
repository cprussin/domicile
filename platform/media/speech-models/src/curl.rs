//! Fetches one of a model's files with `curl`.

use std::io;
use std::path::Path;
use std::process::{Child, Command, ExitStatus, Stdio};

use domicile_speech_files::ModelFile;

/// Where Parakeet's files are, as sherpa-onnx converted it. Each model is at one
/// commit, so what a version of Domicile downloads never changes.
pub const PARAKEET: &str =
    "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8/resolve/84b478d541cdbf0c296a7ab5f1e20a6f8f998114";

/// Where S1-mini's file is, as Superwhisper publishes it.
pub const S1_MINI: &str =
    "https://huggingface.co/superwhisper/s1-mini-GGUF/resolve/34add00a48a2e5d24e5a4ee5405a99620a3a240c";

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

/// Starts adding the rest of `file`, which is in `from`, to `to`.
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
