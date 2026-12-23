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
    /// The shell the engine is being asked to serve, until it answers.
    asked: Mutex<Option<Shell>>,
    /// The shells the desktop's config gave, newest last. A shell not among
    /// them was loaded by hand.
    configs: Mutex<Vec<Shell>>,
}

impl Serving {
    pub fn new(shell: Shell) -> Serving {
        Serving {
            loading: Mutex::new(()),
            configs: Mutex::new(vec![shell.clone()]),
            shell: Mutex::new(shell),
            asked: Mutex::new(None),
        }
    }

    /// The shell the engine took last.
    pub fn shell(&self) -> Shell {
        self.held().clone()
    }

    /// Records the shell a new engine starts on, which has loaded none yet.
    pub fn start_again_on(&self, shell: Shell) {
        *self.held() = shell;
    }

    /// Records that the desktop's config gave `page`, so its next build
    /// replaces it.
    pub fn the_config_gave(&self, page: &Shell) {
        self.held_configs().push(page.clone());
    }

    /// The shell whose files the page runs now: the one being loaded, which
    /// may be refused for what it says, or else the one served.
    pub fn running(&self) -> Shell {
        self.held_asked().clone().unwrap_or_else(|| self.shell())
    }

    /// Asks for `page` with `load`, which [`Serving::running`] names until it
    /// answers, and records it once the engine takes it.
    fn ask(
        &self,
        page: &Shell,
        load: &dyn Fn(&Shell) -> Result<(), CommandError>,
    ) -> Result<(), CommandError> {
        *self.held_asked() = Some(page.clone());
        let answered = load(page);
        if answered.is_ok() {
            *self.held() = page.clone();
        }
        *self.held_asked() = None;
        answered
    }

    fn held_asked(&self) -> MutexGuard<'_, Option<Shell>> {
        self.asked
            .lock()
            .expect("nothing panics holding which shell is asked for")
    }

    fn held(&self) -> MutexGuard<'_, Shell> {
        self.shell
            .lock()
            .expect("nothing panics holding which shell is served")
    }

    fn held_configs(&self) -> MutexGuard<'_, Vec<Shell>> {
        self.configs
            .lock()
            .expect("nothing panics holding the config's shells")
    }

    fn one_load_at_a_time(&self) -> MutexGuard<'_, ()> {
        self.loading.lock().expect("nothing panics loading a shell")
    }
}

/// Asks the engine to serve `page` with `load` until it answers, and records
/// `page` in `serving` once the engine takes it.
///
/// An engine that [is starting](CommandError::engine_is_starting) is asked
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
            serving.ask(page, load)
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

/// [`serve`] for `page`, the config's first build, unless the engine serves a
/// shell other than `old` by then.
pub fn serve_in_place_of(
    old: &Shell,
    page: &Shell,
    serving: &Serving,
    load: &dyn Fn(&Shell) -> Result<(), CommandError>,
    given_up: &dyn Fn() -> bool,
    wait: &mut dyn FnMut(),
) -> Result<Replaced, CommandError> {
    let old_is_served = || serving.shell() == *old;
    serve_while(&old_is_served, page, serving, load, given_up, wait)
}

/// [`serve`] for `page`, a new build of the config, unless a shell the config
/// didn't give is served by then.
pub fn serve_the_configs(
    page: &Shell,
    serving: &Serving,
    load: &dyn Fn(&Shell) -> Result<(), CommandError>,
    given_up: &dyn Fn() -> bool,
    wait: &mut dyn FnMut(),
) -> Result<Replaced, CommandError> {
    let the_configs_is_served = || serving.held_configs().contains(&serving.shell());
    serve_while(&the_configs_is_served, page, serving, load, given_up, wait)
}

/// [`serve`] for `page`, one of the config's, unless `replaceable` says the
/// shell served by then must stay.
fn serve_while(
    replaceable: &dyn Fn() -> bool,
    page: &Shell,
    serving: &Serving,
    load: &dyn Fn(&Shell) -> Result<(), CommandError>,
    given_up: &dyn Fn() -> bool,
    wait: &mut dyn FnMut(),
) -> Result<Replaced, CommandError> {
    serving.the_config_gave(page);
    when_the_engine_answers(
        &mut || {
            let _loading = serving.one_load_at_a_time();
            if !replaceable() {
                return Ok(Replaced::No);
            }
            serving.ask(page, load)?;
            *serving.held_configs() = vec![page.clone()];
            Ok(Replaced::Yes)
        },
        given_up,
        wait,
    )
}

/// Calls `load` until the engine answers it.
///
/// An engine that [is starting](CommandError::engine_is_starting) is asked
/// again after `wait` until `given_up`.
fn when_the_engine_answers<T>(
    load: &mut dyn FnMut() -> Result<T, CommandError>,
    given_up: &dyn Fn() -> bool,
    wait: &mut dyn FnMut(),
) -> Result<T, CommandError> {
    loop {
        match load() {
            Err(why) if why.engine_is_starting() && !given_up() => wait(),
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

    use domicile_protocol::ShellPackage;

    use crate::shell_path::ShellFiles;

    fn shell(root: &str) -> Shell {
        Shell {
            module: PathBuf::from("shell.js"),
            root: PathBuf::from(root),
            files: ShellFiles::Directory,
            origins: Vec::new(),
            package: ShellPackage::unlisted(root),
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
    fn the_shell_being_loaded_is_the_one_running() {
        let serving = Serving::new(shell("/desktops/old"));
        let during = Cell::new(None);
        let refused = CommandError::Refused { why: String::new() };
        serve(
            &shell("/desktops/new"),
            &serving,
            &|_| {
                during.set(Some(serving.running()));
                Err(refused.clone())
            },
            &|| false,
            &mut || {},
        )
        .expect_err("it is refused");
        assert_eq!(
            (during.take(), serving.running()),
            (Some(shell("/desktops/new")), shell("/desktops/old"))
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
                std::thread::spawn(move || {
                    answer.send(reading.shell()).expect("the load listens");
                });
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

    fn reloaded(page: &Shell, serving: &Serving) -> Result<Replaced, CommandError> {
        serve_the_configs(page, serving, &|_| Ok(()), &|| false, &mut || {})
    }

    #[test]
    fn a_config_takes_the_place_of_its_last_build() {
        let serving = Serving::new(shell("/config/1"));
        for build in ["/config/2", "/config/3"] {
            assert_eq!(
                (reloaded(&shell(build), &serving), serving.shell()),
                (Ok(Replaced::Yes), shell(build))
            );
        }
    }

    #[test]
    fn a_config_leaves_a_shell_loaded_by_hand() {
        let serving = Serving::new(shell("/config/1"));
        serve(
            &shell("/by/hand"),
            &serving,
            &|_| Ok(()),
            &|| false,
            &mut || {},
        )
        .expect("it loads");
        assert_eq!(
            (reloaded(&shell("/config/2"), &serving), serving.shell()),
            (Ok(Replaced::No), shell("/by/hand"))
        );

        // Back on either of the config's builds, it reloads again.
        for build in ["/config/1", "/config/2"] {
            let serving = Serving::new(shell("/config/1"));
            let by_hand =
                |page: &str| serve(&shell(page), &serving, &|_| Ok(()), &|| false, &mut || {});
            by_hand("/by/hand").expect("it loads");
            reloaded(&shell("/config/2"), &serving).expect("it is asked");
            by_hand(build).expect("it loads");
            assert_eq!(
                reloaded(&shell("/config/3"), &serving),
                Ok(Replaced::Yes),
                "{build}"
            );
        }
    }

    #[test]
    fn a_config_takes_the_place_of_the_shell_that_followed_the_splash() {
        let serving = Serving::new(shell("/run/splash"));
        serve_in_place_of(
            &shell("/run/splash"),
            &shell("/config/1"),
            &serving,
            &|_| Ok(()),
            &|| false,
            &mut || {},
        )
        .expect("it loads");
        assert_eq!(reloaded(&shell("/config/2"), &serving), Ok(Replaced::Yes));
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
