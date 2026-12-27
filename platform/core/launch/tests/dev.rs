//! Tests for what `domicile dev` asks the desktop for.

use std::cell::Cell;
use std::path::{Path, PathBuf};

use domicile_control::shell_origin::ShellOrigin;
use domicile_control::{Request, Response};
use domicile_launch::dev::{dev_socket, going_back, loaded, loading};
use domicile_launch::shell_path::{Shell, ShellFiles};
use domicile_protocol::ShellPackage;

fn origin(text: &str) -> ShellOrigin {
    ShellOrigin::try_from(text.to_string()).expect("an origin")
}

#[test]
fn each_dev_server_has_a_socket_of_its_own() {
    // Two `domicile dev`s, for two shells, must not take each other's socket.
    assert_eq!(
        dev_socket(Path::new("/run/user/1000"), 42),
        PathBuf::from("/run/user/1000/domicile-dev.42.sock")
    );
}

#[test]
fn the_dev_server_is_loaded_as_one() {
    assert_eq!(
        loading(&Shell {
            files: ShellFiles::DevServer,
            package: ShellPackage::unlisted("/desktops/mine"),
            origins: vec![origin("https://api.example.com")],
            module: PathBuf::from("domicile-dev-shell.js"),
            root: PathBuf::from("/run/dev.sock"),
        }),
        Request::LoadShell {
            dev_server: true,
            package: ShellPackage::unlisted("/desktops/mine"),
            origins: vec![origin("https://api.example.com")],
            module: PathBuf::from("domicile-dev-shell.js"),
            root: PathBuf::from("/run/dev.sock"),
        }
    );
}

#[test]
fn stopping_goes_back_to_the_shell_dev_replaced() {
    // The module is relative to its root, and may be below it.
    assert_eq!(
        going_back(Response::Shell {
            dev_server: false,
            package: ShellPackage::unlisted("/desktops/mine"),
            origins: vec![origin("https://api.example.com")],
            module: PathBuf::from("/c/shells/abc/dist/shell.js"),
            root: PathBuf::from("/c/shells/abc"),
        }),
        Ok(Request::LoadShell {
            dev_server: false,
            package: ShellPackage::unlisted("/desktops/mine"),
            origins: vec![origin("https://api.example.com")],
            module: PathBuf::from("dist/shell.js"),
            root: PathBuf::from("/c/shells/abc"),
        })
    );
}

#[test]
fn stopping_goes_back_to_another_dev_server_if_it_replaced_one() {
    assert_eq!(
        going_back(Response::Shell {
            dev_server: true,
            package: ShellPackage::unlisted("/desktops/mine"),
            origins: Vec::new(),
            module: PathBuf::from("/run/dev.7.sock/domicile-dev-shell.js"),
            root: PathBuf::from("/run/dev.7.sock"),
        }),
        Ok(Request::LoadShell {
            dev_server: true,
            package: ShellPackage::unlisted("/desktops/mine"),
            origins: Vec::new(),
            module: PathBuf::from("domicile-dev-shell.js"),
            root: PathBuf::from("/run/dev.7.sock"),
        })
    );
}

#[test]
fn a_desktop_that_will_not_say_its_shell_stops_dev_before_it_starts() {
    // Without the shell to go back to, stopping would leave the desktop on a
    // dev server that is gone.
    let Err(why) = going_back(Response::Refused {
        why: "the engine is restarting".into(),
    }) else {
        panic!("a refusal is not a shell");
    };
    assert!(why.contains("the engine is restarting"), "{why}");

    let Err(why) = going_back(Response::Done) else {
        panic!("an answer that is not a shell is not one");
    };
    assert!(why.contains("Done"), "{why}");
}

#[test]
fn a_module_outside_its_root_is_not_a_shell_to_go_back_to() {
    let Err(why) = going_back(Response::Shell {
        dev_server: false,
        package: ShellPackage::unlisted("/desktops/mine"),
        origins: Vec::new(),
        module: PathBuf::from("/elsewhere/shell.js"),
        root: PathBuf::from("/c/shells/abc"),
    }) else {
        panic!("the engine cannot serve a module outside its root");
    };
    assert!(why.contains("/elsewhere/shell.js"), "{why}");
}

fn starting() -> Response {
    Response::EngineStarting {
        why: "the engine is not answering".into(),
    }
}

#[test]
fn going_back_waits_for_an_engine_that_is_restarting() {
    // The dev server stops next, so a desktop left on it has no shell.
    let (asks, waits) = (Cell::new(0), Cell::new(0));
    let answer = loaded(
        &|| {
            asks.set(asks.get() + 1);
            Ok(match asks.get() {
                3 => Response::Shell {
                    dev_server: false,
                    package: ShellPackage::unlisted("/desktops/mine"),
                    origins: Vec::new(),
                    module: PathBuf::from("/c/shells/abc/shell.js"),
                    root: PathBuf::from("/c/shells/abc"),
                },
                _ => starting(),
            })
        },
        &|| false,
        &|| waits.set(waits.get() + 1),
    );
    assert_eq!((answer, asks.get(), waits.get()), (Ok(()), 3, 2));
}

#[test]
fn an_engine_that_never_comes_back_is_given_up_on() {
    let answer = loaded(&|| Ok(starting()), &|| true, &|| {
        panic!("given up on, so not waited for")
    });
    assert_eq!(answer, Err("the engine is not answering".to_string()));
}

#[test]
fn a_shell_the_engine_refuses_is_not_asked_for_again() {
    let answer = loaded(
        &|| {
            Ok(Response::Refused {
                why: "no Shell export".into(),
            })
        },
        &|| false,
        &|| panic!("a refusal is final"),
    );
    assert_eq!(answer, Err("no Shell export".to_string()));
}
