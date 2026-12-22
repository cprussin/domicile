//! Tests for lending a `domicile debug-pipe` connection to the engine's
//! DevTools pipe for as long as its script is let in.

use std::io::{BufRead as _, BufReader, Read as _, Write as _};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::Path;
use std::thread::JoinHandle;
use std::time::Duration;

use domicile_launch::control::Driving;
use domicile_launch::debug_lending::{drive, Desk, Patience};

const BRIEFLY: Patience = Patience {
    deciding: Duration::from_secs(5),
    opening: Duration::from_secs(5),
};

const THE_WHOLE_DESK: &str = "{\"type\":\"system_reply\",\"id\":1,\"reply\":{\"kind\":\"agent\",\
                              \"reach\":{\"type\":\"desk\"},\"session\":3}}\n";

const SOME_WINDOWS: &str = "{\"type\":\"system_reply\",\"id\":1,\"reply\":{\"kind\":\"agent\",\
                            \"reach\":{\"type\":\"windows\",\"windows\":[]},\"session\":3}}\n";

const NARROWED: &str = "{\"type\":\"system_event\",\"id\":1,\"event\":{\"kind\":\"agent_reach\",\
                        \"reach\":{\"type\":\"windows\",\"windows\":[]}}}\n";

const ENDED: &str = "{\"type\":\"system_end\",\"id\":1,\"end\":{\"kind\":\"stopped\"}}\n";

const NO_WINDOWS: &str = "{\"type\":\"window_list\",\"windows\":[]}\n";

const A_PRIVATE_WINDOW: &str = "{\"type\":\"window_list\",\"windows\":[{\"id\":\"w1\",\
                                \"kind\":\"browser\",\"title\":\"\",\"private\":true}]}\n";

const OPENED: &str = "{\"type\":\"debug_pipe\"}\n";

#[test]
fn messages_go_both_ways_until_the_script_hangs_up() {
    let desk = a_desk(THE_WHOLE_DESK, OPENED);
    let mut client = desk.drive();

    assert_eq!(
        client.heard(),
        "{\"type\":\"agent\",\"reach\":{\"type\":\"desk\"},\"session\":3}\n"
    );
    assert!(desk.compositor_heard().contains("\"debugging\":true"));
    assert_eq!(
        desk.engine_heard(),
        "{\"type\":\"debug_pipe\",\"version\":1,\"agent\":\"agent-3\"}\n"
    );

    client.says("{\"id\":1}\n");
    assert_eq!(desk.engine_heard(), "{\"id\":1}\n");
    desk.engine_says("{\"id\":1,\"result\":{}}\n");
    assert_eq!(client.heard(), "{\"id\":1,\"result\":{}}\n");

    client.hangs_up();
    assert_eq!(desk.engine_heard(), "", "the engine is hung up on");
    assert_eq!(desk.compositor_heard(), "", "the compositor lets it go");
}

#[test]
fn a_message_the_engine_sends_with_its_answer_is_kept() {
    let desk = a_desk(
        THE_WHOLE_DESK,
        "{\"type\":\"debug_pipe\"}\n{\"method\":\"Target.attachedToTarget\"}\n",
    );
    let mut client = desk.drive();

    client.heard();
    assert_eq!(client.heard(), "{\"method\":\"Target.attachedToTarget\"}\n");
    client.hangs_up();
}

#[test]
fn a_script_the_user_stops_is_hung_up_on() {
    let desk = a_desk(THE_WHOLE_DESK, OPENED);
    let mut client = desk.drive();
    client.heard();

    desk.compositor_says(ENDED);

    assert_eq!(client.heard(), "");
    client.done();
}

#[test]
fn a_script_the_user_narrows_to_some_windows_is_hung_up_on() {
    let desk = a_desk(THE_WHOLE_DESK, OPENED);
    let mut client = desk.drive();
    client.heard();

    desk.compositor_says(NARROWED);

    assert_eq!(client.heard(), "");
    client.done();
}

#[test]
fn a_script_is_hung_up_on_when_the_engine_goes() {
    let desk = a_desk(THE_WHOLE_DESK, OPENED);
    let mut client = desk.drive();
    client.heard();

    desk.engine_goes();

    assert_eq!(client.heard(), "");
    client.done();
}

#[test]
fn a_script_let_reach_only_some_windows_is_refused_before_the_engine_hears_of_it() {
    let desk = a_desk(SOME_WINDOWS, OPENED);
    let mut client = desk.drive();

    let answer = client.heard();
    assert!(
        answer.contains("refused") && answer.contains("the entire desktop"),
        "{answer}"
    );
    client.done();
    assert!(!desk.engine.asked(), "the engine was asked for a pipe");
}

#[test]
fn a_refusal_from_the_engine_is_quoted_to_the_script() {
    let desk = a_desk(
        THE_WHOLE_DESK,
        "{\"type\":\"refused\",\"why\":\"one is open\"}\n",
    );
    let mut client = desk.drive();

    let answer = client.heard();
    assert!(
        answer.contains("refused") && answer.contains("one is open"),
        "{answer}"
    );
    client.done();
}

#[test]
fn a_script_with_the_shells_page_goes_on_while_no_private_window_opens() {
    let desk = a_desk(THE_WHOLE_DESK, OPENED);
    let mut client = desk.drive_with_shell();
    desk.lists(NO_WINDOWS);
    client.heard();

    desk.lists(NO_WINDOWS);

    desk.engine_heard();
    client.says("{\"id\":1}\n");
    assert_eq!(desk.engine_heard(), "{\"id\":1}\n");
    client.hangs_up();
}

#[test]
fn a_script_is_refused_the_shells_page_while_a_private_window_is_open() {
    let desk = a_desk(THE_WHOLE_DESK, OPENED);
    let mut client = desk.drive_with_shell();
    desk.lists(A_PRIVATE_WINDOW);

    let answer = client.heard();
    assert!(
        answer.contains("refused") && answer.contains("private window"),
        "{answer}"
    );
    client.done();
    assert!(!desk.engine.asked(), "the engine was asked for a pipe");
}

#[test]
fn a_private_window_that_opens_ends_a_script_with_the_shells_page() {
    let desk = a_desk(THE_WHOLE_DESK, OPENED);
    let mut client = desk.drive_with_shell();
    desk.lists(NO_WINDOWS);
    client.heard();

    desk.lists(A_PRIVATE_WINDOW);

    assert_eq!(client.heard(), "");
    client.done();
}

/// A compositor and an engine, each answering its first line.
struct FakeDesk {
    scratch: tempfile::TempDir,
    compositor: Peer,
    /// The connection that watches the compositor's windows.
    watching: Peer,
    engine: Peer,
}

fn a_desk(let_in: &'static str, opened: &'static str) -> FakeDesk {
    let scratch = tempfile::tempdir().expect("a temp directory");
    let [compositor, watching] = peers(&scratch.path().join("chrome.sock"), [let_in, ""]);
    let [engine] = peers(&scratch.path().join("engine.sock"), [opened]);
    FakeDesk {
        scratch,
        compositor,
        watching,
        engine,
    }
}

impl FakeDesk {
    /// Lends this desk to a script, and returns the script's end.
    fn drive(&self) -> Script {
        self.driven(false)
    }

    /// As [`FakeDesk::drive`], the shell's page with it.
    fn drive_with_shell(&self) -> Script {
        self.driven(true)
    }

    fn driven(&self, shell: bool) -> Script {
        let (desktop, client) = UnixStream::pair().expect("a connection");
        let (chrome, engine) = (
            self.scratch.path().join("chrome.sock"),
            self.scratch.path().join("engine.sock"),
        );
        let driving = std::thread::spawn(move || {
            drive(
                Driving {
                    agent: "Playwright".to_string(),
                    shell,
                    lines: BufReader::new(desktop.try_clone().expect("readable")),
                    client: desktop,
                },
                Desk {
                    chrome: &chrome,
                    engine: &engine,
                },
                BRIEFLY,
            );
        });
        Script {
            lines: BufReader::new(client),
            driving,
        }
    }

    fn compositor_heard(&self) -> String {
        self.compositor.heard()
    }

    fn compositor_says(&self, line: &str) {
        self.compositor.says(line);
    }

    /// Tells whoever watches the desk's windows that they are `windows`.
    fn lists(&self, windows: &str) {
        self.watching.says(windows);
    }

    fn engine_heard(&self) -> String {
        self.engine.heard()
    }

    fn engine_says(&self, line: &str) {
        self.engine.says(line);
    }

    fn engine_goes(&self) {
        self.engine
            .dialed()
            .shutdown(std::net::Shutdown::Both)
            .expect("it hangs up");
    }
}

/// A script's end of the connection, and the thread that serves it.
struct Script {
    lines: BufReader<UnixStream>,
    driving: JoinHandle<()>,
}

impl Script {
    /// The next line it hears, empty once hung up on.
    fn heard(&mut self) -> String {
        let mut line = String::new();
        self.lines.read_line(&mut line).expect("readable");
        line
    }

    fn says(&mut self, line: &str) {
        self.lines
            .get_mut()
            .write_all(line.as_bytes())
            .expect("the desktop hears");
    }

    /// Hangs up, and waits for the desktop to finish.
    fn hangs_up(self) {
        drop(self.lines);
        self.driving.join().expect("driving ends with the script");
    }

    /// Waits for the desktop to finish, still connected.
    fn done(mut self) {
        let mut rest = Vec::new();
        self.lines.read_to_end(&mut rest).expect("readable");
        self.driving.join().expect("driving ends with the desktop");
    }
}

/// A connection whose first line is answered, and which then says and hears
/// what a test asks of it.
struct Peer {
    connected: std::sync::mpsc::Receiver<Dialed>,
    dialed: std::sync::OnceLock<Dialed>,
}

struct Dialed {
    stream: UnixStream,
    lines: std::sync::Mutex<std::sync::mpsc::Receiver<String>>,
}

/// The peers a socket at `path` serves, one for each of `answers`, in the
/// order they are dialed.
fn peers<const N: usize>(path: &Path, answers: [&'static str; N]) -> [Peer; N] {
    let listener = UnixListener::bind(path).expect("a socket to answer on");
    let (connects, peers): (Vec<_>, Vec<_>) = answers
        .into_iter()
        .map(|answer| {
            let (connect, connected) = std::sync::mpsc::channel();
            let peer = Peer {
                connected,
                dialed: std::sync::OnceLock::new(),
            };
            ((answer, connect), peer)
        })
        .unzip();
    std::thread::spawn(move || {
        for (answer, connect) in connects {
            let (stream, _) = listener.accept().expect("the desktop dialed");
            std::thread::spawn(move || answered(stream, answer, &connect));
        }
    });
    peers.try_into().ok().expect("a peer for each answer")
}

/// Answers `stream`'s first line with `answer`, then hears the rest.
fn answered(mut stream: UnixStream, answer: &str, connect: &std::sync::mpsc::Sender<Dialed>) {
    let (hear, lines) = std::sync::mpsc::channel();
    let mut reader = BufReader::new(stream.try_clone().expect("readable"));
    let mut first = String::new();
    reader.read_line(&mut first).expect("the desktop asked");
    hear.send(first).expect("the test listens");
    stream.write_all(answer.as_bytes()).expect("it answers");
    let _ = connect.send(Dialed {
        stream,
        lines: std::sync::Mutex::new(lines),
    });
    for line in reader.lines().map_while(Result::ok) {
        let _ = hear.send(format!("{line}\n"));
    }
}

impl Peer {
    fn connection(&self) -> &Dialed {
        self.dialed
            .get_or_init(|| self.connected.recv().expect("the desktop dialed"))
    }

    fn dialed(&self) -> &UnixStream {
        &self.connection().stream
    }

    /// The next line it hears, empty once hung up on.
    fn heard(&self) -> String {
        self.connection()
            .lines
            .lock()
            .unwrap()
            .recv()
            .unwrap_or_default()
    }

    fn says(&self, line: &str) {
        self.dialed()
            .write_all(line.as_bytes())
            .expect("the desktop hears");
    }

    /// Whether the desktop ever dialed it.
    fn asked(&self) -> bool {
        self.connected.try_recv().is_ok()
    }
}
