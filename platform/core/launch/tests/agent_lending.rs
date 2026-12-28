//! Tests for `domicile agent`: how an agent's end reaches its command.

use std::io::{BufRead as _, BufReader, Write as _};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread::JoinHandle;
use std::time::Duration;

use domicile_launch::agent_lending::{admit, STOPPED};
use domicile_launch::control::Admission;

const LET_IN: &str = "{\"type\":\"system_reply\",\"id\":1,\"reply\":{\"kind\":\"agent\",\
                      \"reach\":{\"type\":\"desk\"},\"session\":12}}\n";
const ENDED: &str = "{\"type\":\"system_end\",\"id\":1,\"end\":{\"kind\":\"stopped\"}}\n";

#[test]
fn an_agent_the_shell_stops_is_told_so() {
    let said = said_to_an_agent(format!("{LET_IN}{ENDED}"));
    assert_eq!(said.len(), 2, "{said:?}");
    assert!(
        said[1].contains("refused") && said[1].contains("stopped"),
        "{said:?}"
    );
}

#[test]
fn an_agent_whose_compositor_goes_is_only_hung_up_on() {
    let said = said_to_an_agent(LET_IN.to_string());
    assert_eq!(said.len(), 1, "{said:?}");
}

#[test]
fn an_agent_the_user_refuses_is_told_so() {
    let said = said_to_an_agent(failing("canceled"));
    assert_eq!(said.len(), 1, "{said:?}");
    assert!(said[0].contains("refused"), "{said:?}");
}

/// As while the desktop is locked.
#[test]
fn an_agent_the_user_was_not_asked_about_is_told_why() {
    let said = said_to_an_agent(failing("locked"));
    assert_eq!(
        said,
        [r#"{"type":"not_asked","why":"it is not in"}"#.to_string()]
    );
}

/// As while the compositor restarts.
#[test]
fn an_agent_whose_compositor_went_before_it_answered_is_only_hung_up_on() {
    assert_eq!(said_to_an_agent(String::new()), Vec::<String>::new());
}

#[test]
fn the_command_exits_apart_for_a_refusal_and_a_desktop_away() {
    let refused = "{\"type\":\"refused\",\"why\":\"the user did not let it in\"}\n";
    assert_eq!(exit_of_an_agent_answered(refused), Some(STOPPED.into()));
    let locked = "{\"type\":\"not_asked\",\"why\":\"the desktop is locked\"}\n";
    assert_eq!(exit_of_an_agent_answered(locked), Some(1));
    assert_eq!(exit_of_an_agent_answered(""), Some(1));
}

#[test]
fn the_command_exits_apart_for_a_stop_and_a_hang_up() {
    let stopped = "{\"type\":\"refused\",\"why\":\"the user stopped it\"}\n";
    assert_eq!(exit_of_an_agent(stopped), Some(STOPPED.into()));
    assert_eq!(exit_of_an_agent(""), Some(1));
}

/// A compositor's answer that it did not let the agent in, for `kind`.
fn failing(kind: &str) -> String {
    format!(
        "{{\"type\":\"system_reply\",\"id\":1,\"reply\":{{\"kind\":\"failed\",\
         \"error\":{{\"kind\":\"{kind}\",\"message\":\"it is not in\"}}}}}}\n"
    )
}

/// The lines an agent's client hears from a compositor that says `with` and
/// goes.
fn said_to_an_agent(with: String) -> Vec<String> {
    let (_scratch, chrome) = scratch();
    let compositor = answering_once(&chrome, with);
    let (desktop, client) = UnixStream::pair().expect("a connection");
    let admission = Admission {
        agent: "Claude Code".to_string(),
        sign_in: None,
        pass: None,
        lines: BufReader::new(desktop.try_clone().expect("readable")),
        client: desktop,
    };
    let lending = std::thread::spawn(move || admit(admission, &chrome, Duration::from_secs(5)));

    let said = BufReader::new(client)
        .lines()
        .map(|line| line.expect("a line"))
        .collect();
    compositor.join().expect("the compositor went");
    lending.join().expect("the lend ended with its compositor");
    said
}

/// How `domicile agent` exits, on a desktop that answers `first` and hangs up.
fn exit_of_an_agent_answered(first: &str) -> Option<i32> {
    let (_scratch, socket) = scratch();
    let desktop = answering_once(&socket, first.to_string());
    let exit = Command::new(env!("CARGO_BIN_EXE_domicile"))
        .args(["agent", "Claude Code"])
        .env("DOMICILE_SOCK", &socket)
        .stdin(Stdio::null())
        .status()
        .expect("domicile starts");
    desktop.join().expect("the desktop went");
    exit.code()
}

/// How `domicile agent` exits, on a desktop that lets it in, then says `last`
/// and hangs up.
fn exit_of_an_agent(last: &'static str) -> Option<i32> {
    let (_scratch, socket) = scratch();
    let listener = UnixListener::bind(&socket).expect("the desktop binds its socket");
    let mut agent = Command::new(env!("CARGO_BIN_EXE_domicile"))
        .args(["agent", "Claude Code"])
        .env("DOMICILE_SOCK", &socket)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("domicile starts");
    let (mut desktop, _) = listener.accept().expect("the command dialed");
    BufReader::new(desktop.try_clone().expect("readable"))
        .read_line(&mut String::new())
        .expect("the command asked");
    desktop
        .write_all(b"{\"type\":\"agent\",\"reach\":{\"type\":\"desk\"},\"session\":12}\n")
        .expect("the desktop lets it in");
    let mut let_in = String::new();
    BufReader::new(agent.stdout.take().expect("stdout is piped"))
        .read_line(&mut let_in)
        .expect("the command says it is in");
    assert!(let_in.contains("12"), "{let_in}");
    // Held open: the agent stays in until its stdin ends.
    let _stdin = agent.stdin.take();
    desktop.write_all(last.as_bytes()).expect("it ends");
    drop(desktop);
    agent.wait().expect("domicile exits").code()
}

/// Listens at `path`, reads one line from the first to connect, says `with`
/// and hangs up.
fn answering_once(path: &Path, with: String) -> JoinHandle<()> {
    let listener = UnixListener::bind(path).expect("it binds its socket");
    std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().expect("a client dialed");
        BufReader::new(stream.try_clone().expect("readable"))
            .read_line(&mut String::new())
            .expect("the client asked");
        stream.write_all(with.as_bytes()).expect("it answers");
    })
}

fn scratch() -> (tempfile::TempDir, PathBuf) {
    let directory = tempfile::tempdir().expect("a temp directory");
    let path = directory.path().join("desk.sock");
    (directory, path)
}
