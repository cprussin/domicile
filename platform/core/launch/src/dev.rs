//! What `domicile dev` asks the desktop for.
//!
//! `domicile dev <entry>` runs the builder's dev server on a socket, loads the
//! shell from it, and on Ctrl-C loads the shell it replaced again. See
//! docs/WRITING-A-SHELL.md#hot-module-replacement.

use std::path::{Path, PathBuf};

use crate::shell_path::{Shell, ShellFiles};
use domicile_control::socket::AskError;
use domicile_control::{Request, Response};

/// Where the dev server of the `domicile dev` with process id `pid` listens:
/// in the user's runtime directory, which only they can open.
pub fn dev_socket(runtime: &Path, pid: u32) -> PathBuf {
    runtime.join(format!("domicile-dev.{pid}.sock"))
}

/// The request that serves `shell`.
pub fn loading(shell: &Shell) -> Request {
    Request::LoadShell {
        dev_server: shell.files == ShellFiles::DevServer,
        module: shell.module.clone(),
        origins: shell.origins.clone(),
        package: shell.package.clone(),
        root: shell.root.clone(),
    }
}

/// The request that loads again the shell `which-shell` answered with, or why
/// there is none.
pub fn going_back(answer: Response) -> Result<Request, String> {
    match answer {
        Response::Shell {
            module,
            root,
            dev_server,
            origins,
            package,
        } => {
            let relative = module.strip_prefix(&root).map_err(|_| {
                format!(
                    "the desktop serves {} from {}, which does not hold it",
                    module.display(),
                    root.display()
                )
            })?;
            Ok(Request::LoadShell {
                dev_server,
                module: relative.to_path_buf(),
                origins,
                package,
                root,
            })
        }
        Response::Refused { why } => Err(format!(
            "the desktop would not say which shell it serves: {why}"
        )),
        other => Err(format!(
            "the desktop answered which-shell with {other:?}, which is not a shell"
        )),
    }
}

/// Sends a [`Request::LoadShell`] with `ask` until the engine takes it, or
/// says why it did not.
///
/// An engine that is starting, as after a crash, is asked again after `wait`
/// until `given_up`. Any other answer is final.
pub fn loaded(
    ask: &dyn Fn() -> Result<Response, AskError>,
    given_up: &dyn Fn() -> bool,
    wait: &dyn Fn(),
) -> Result<(), String> {
    loop {
        match ask().map_err(|why| why.to_string())? {
            Response::Shell { .. } => return Ok(()),
            Response::EngineStarting { .. } if !given_up() => wait(),
            Response::EngineStarting { why } | Response::Refused { why } => return Err(why),
            other => {
                return Err(format!(
                    "the desktop answered load-shell with {other:?}, which is not a shell"
                ))
            }
        }
    }
}
