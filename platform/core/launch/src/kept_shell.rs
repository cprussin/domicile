//! The shell the user kept after trying it, which runs in place of the
//! configured one until they go back.
//!
//! `$XDG_STATE_HOME/domicile/kept-shell.json` names it, and the configured
//! shell it is instead of. Naming another shell in the config leaves the file
//! behind, so an edit to the config is never without effect.

use std::io;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

const FILE: &str = "kept-shell.json";

/// Where a desktop's kept shell is.
#[derive(Debug, Clone)]
pub struct KeptShells {
    directory: PathBuf,
    configured: String,
}

#[derive(Serialize, Deserialize)]
struct Kept {
    /// What `domicile` runs: a package's name and version, or a path.
    shell: String,
    instead_of: String,
}

impl KeptShells {
    /// The one in `directory`, Domicile's state directory, for a desktop whose
    /// config names the shell `configured`.
    pub fn new(directory: PathBuf, configured: String) -> Self {
        Self {
            directory,
            configured,
        }
    }

    /// The shell to run in place of the configured one, if any.
    pub fn shell(&self) -> Result<Option<String>, String> {
        let file = self.file();
        let text = match std::fs::read_to_string(&file) {
            Err(why) if why.kind() == io::ErrorKind::NotFound => return Ok(None),
            read => read.map_err(|why| format!("cannot read {}: {why}", file.display()))?,
        };
        let kept: Kept = serde_json::from_str(&text)
            .map_err(|why| format!("{} is no kept shell: {why}", file.display()))?;
        Ok((same_shell(&kept.instead_of) == same_shell(&self.configured)).then_some(kept.shell))
    }

    /// Runs `shell` in place of the configured one from the next start on.
    /// Keeping the configured one itself forgets any other.
    pub fn keep(&self, shell: &str) -> Result<(), String> {
        if same_shell(shell) == same_shell(&self.configured) {
            return self.forget();
        }
        let kept = serde_json::to_string(&Kept {
            shell: shell.to_string(),
            instead_of: self.configured.clone(),
        })
        .expect("a kept shell serializes");
        let file = self.file();
        std::fs::create_dir_all(&self.directory)
            .and_then(|()| tempfile::NamedTempFile::new_in(&self.directory))
            .and_then(|staged| {
                std::fs::write(staged.path(), kept)?;
                staged.persist(&file).map_err(|why| why.error)
            })
            .map(|_| ())
            .map_err(|why| format!("cannot write {}: {why}", file.display()))
    }

    /// Runs the configured shell from the next start on.
    pub fn forget(&self) -> Result<(), String> {
        let file = self.file();
        match std::fs::remove_file(&file) {
            Err(why) if why.kind() == io::ErrorKind::NotFound => Ok(()),
            removed => removed.map_err(|why| format!("cannot remove {}: {why}", file.display())),
        }
    }

    fn file(&self) -> PathBuf {
        self.directory.join(FILE)
    }
}

/// `shell` without the hash of a Nix store path, which changes each time the
/// same shell is built again.
pub(crate) fn same_shell(shell: &str) -> &str {
    shell
        .strip_prefix("/nix/store/")
        .and_then(|built| built.split_once('-'))
        .map_or(shell, |(_, named)| named)
}
