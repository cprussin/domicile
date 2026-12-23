//! Asking the engine to serve a shell, and recording which one it serves.

use std::sync::{Mutex, MutexGuard};

use crate::command_socket::CommandError;
use crate::shell_path::Shell;

/// The shell the engine serves.
pub struct Serving {
    /// Held across each ask, so concurrent loads record the shell the engine
    /// took last. Apart from `shell`, which is read while a load runs.
    loading: Mutex<()>,
    shell: Mutex<Shell>,
}

impl Serving {
    pub fn new(shell: Shell) -> Serving {
        Serving {
            loading: Mutex::new(()),
            shell: Mutex::new(shell),
        }
    }

    /// The shell the engine took last.
    pub fn shell(&self) -> Shell {
        self.held().clone()
    }

    fn held(&self) -> MutexGuard<'_, Shell> {
        self.shell
            .lock()
            .expect("nothing panics holding which shell is served")
    }

    fn one_load_at_a_time(&self) -> MutexGuard<'_, ()> {
        self.loading.lock().expect("nothing panics loading a shell")
    }
}

/// Asks the engine to serve `page` with `load` until it answers, and records
/// `page` in `serving` once the engine takes it.
///
/// [`CommandError::NoEngine`] and [`CommandError::NoShellWindow`] are asked
/// again after `wait` until `given_up`. Any other answer is final, and a
/// refusal leaves `serving` as it was.
pub fn serve(
    page: &Shell,
    serving: &Serving,
    load: &dyn Fn(&Shell) -> Result<(), CommandError>,
    given_up: &dyn Fn() -> bool,
    wait: &mut dyn FnMut(),
) -> Result<(), CommandError> {
    when_the_engine_answers(
        &mut || {
            let _loading = serving.one_load_at_a_time();
            load(page)?;
            *serving.held() = page.clone();
            Ok(())
        },
        given_up,
        wait,
    )
}

/// Whether [`serve_in_place_of`] loaded its shell.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Replaced {
    Yes,
    /// Another shell was served by then, and still is.
    No,
}

/// [`serve`], unless the engine serves a shell other than `old` by then.
pub fn serve_in_place_of(
    old: &Shell,
    page: &Shell,
    serving: &Serving,
    load: &dyn Fn(&Shell) -> Result<(), CommandError>,
    given_up: &dyn Fn() -> bool,
    wait: &mut dyn FnMut(),
) -> Result<Replaced, CommandError> {
    when_the_engine_answers(
        &mut || {
            let _loading = serving.one_load_at_a_time();
            if serving.shell() != *old {
                return Ok(Replaced::No);
            }
            load(page)?;
            *serving.held() = page.clone();
            Ok(Replaced::Yes)
        },
        given_up,
        wait,
    )
}

/// Calls `load` until the engine answers it.
///
/// The engine may not have bound its command socket yet, may have no shell
/// window until its first page commits, or may be being replaced after a
/// crash. Those answers are asked again after `wait` until `given_up`.
fn when_the_engine_answers<T>(
    load: &mut dyn FnMut() -> Result<T, CommandError>,
    given_up: &dyn Fn() -> bool,
    wait: &mut dyn FnMut(),
) -> Result<T, CommandError> {
    loop {
        match load() {
            Err(CommandError::NoEngine { .. } | CommandError::NoShellWindow) if !given_up() => {
                wait()
            }
            answered => return answered,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    use std::cell::Cell;
    use std::path::PathBuf;
    use std::sync::mpsc::channel;
    use std::sync::Arc;
    use std::time::Duration;

    use crate::shell_path::ShellFiles;

    fn shell(root: &str) -> Shell {
        Shell {
            module: PathBuf::from("shell.js"),
            root: PathBuf::from(root),
            files: ShellFiles::Directory,
            origins: Vec::new(),
        }
    }

    #[test]
    fn a_shell_the_engine_takes_after_a_missing_window_is_served() {
        let serving = Serving::new(shell("/desktops/old"));
        let answers = Cell::new(0);
        let loaded = serve(
            &shell("/desktops/new"),
            &serving,
            &|_| {
                answers.set(answers.get() + 1);
                match answers.get() {
                    2 => Ok(()),
                    _ => Err(CommandError::NoShellWindow),
                }
            },
            &|| false,
            &mut || {},
        );
        assert_eq!((loaded, serving.shell()), (Ok(()), shell("/desktops/new")));
    }

    #[test]
    fn a_refused_shell_is_final_and_leaves_the_served_one() {
        let serving = Serving::new(shell("/desktops/old"));
        let refused = CommandError::Refused {
            why: "no Shell export".to_string(),
        };
        let loaded = serve(
            &shell("/desktops/new"),
            &serving,
            &|_| Err(refused.clone()),
            &|| false,
            &mut || panic!("a refusal is not asked again"),
        );
        assert_eq!(
            (loaded, serving.shell()),
            (Err(refused), shell("/desktops/old"))
        );
    }

    #[test]
    fn the_served_shell_is_read_while_another_loads() {
        let serving = Arc::new(Serving::new(shell("/desktops/old")));
        let read = Cell::new(None);
        let loaded = serve(
            &shell("/desktops/new"),
            &serving,
            &|_| {
                let (answer, answered) = channel();
                let reading = Arc::clone(&serving);
                std::thread::spawn(move || answer.send(reading.shell()));
                read.set(answered.recv_timeout(Duration::from_secs(5)).ok());
                Ok(())
            },
            &|| false,
            &mut || {},
        );
        assert_eq!(
            (loaded, read.into_inner()),
            (Ok(()), Some(shell("/desktops/old")))
        );
    }

    #[test]
    fn a_first_build_takes_the_splashs_place() {
        let serving = Serving::new(shell("/run/splash"));
        let loaded = serve_in_place_of(
            &shell("/run/splash"),
            &shell("/desktops/first"),
            &serving,
            &|_| Ok(()),
            &|| false,
            &mut || {},
        );
        assert_eq!(
            (loaded, serving.shell()),
            (Ok(Replaced::Yes), shell("/desktops/first"))
        );
    }

    #[test]
    fn a_first_build_leaves_a_shell_loaded_over_the_splash() {
        let serving = Serving::new(shell("/desktops/asked-for"));
        let loaded = serve_in_place_of(
            &shell("/run/splash"),
            &shell("/desktops/first"),
            &serving,
            &|_| panic!("the splash is gone, so nothing is loaded over it"),
            &|| false,
            &mut || {},
        );
        assert_eq!(
            (loaded, serving.shell()),
            (Ok(Replaced::No), shell("/desktops/asked-for"))
        );
    }

    fn starting() -> CommandError {
        CommandError::NoEngine {
            path: "command.sock".to_string(),
        }
    }

    #[test]
    fn an_engine_still_starting_is_asked_again() {
        let answers = Cell::new(0);
        let waits = Cell::new(0);
        let loaded = when_the_engine_answers(
            &mut || {
                answers.set(answers.get() + 1);
                match answers.get() {
                    3 => Ok(()),
                    _ => Err(starting()),
                }
            },
            &|| false,
            &mut || waits.set(waits.get() + 1),
        );
        assert_eq!((loaded, answers.get(), waits.get()), (Ok(()), 3, 2));
    }

    #[test]
    fn an_engine_that_never_starts_is_given_up_on() {
        let loaded =
            when_the_engine_answers(&mut || Err::<(), _>(starting()), &|| true, &mut || {
                panic!("given up on, so not waited for")
            });
        assert_eq!(loaded, Err(starting()));
    }
}
