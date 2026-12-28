//! What the user asks to change in the shell they are trying, and who hears it.

use std::io::{BufRead as _, BufReader, Read as _, Write as _};
use std::net::Shutdown;
use std::os::unix::net::UnixStream;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver};
use std::sync::Arc;
use std::time::Duration;

use domicile_control::{TrialAsk, TrialChanges};
use domicile_launch::control::Changer;
use domicile_launch::trial_changes::Changes;

/// How long anything here may take.
const PATIENCE: Duration = Duration::from_secs(10);

/// A trial, and what the card said of its changes each time that was another.
struct Trial {
    changes: Arc<Changes>,
    on: Arc<AtomicBool>,
}

impl Trial {
    fn new() -> Self {
        Self {
            changes: Arc::default(),
            on: Arc::new(AtomicBool::new(true)),
        }
    }

    /// A program that takes changes.
    fn taker(&self) -> (UnixStream, Receiver<Option<TrialChanges>>) {
        let (client, desktop) = UnixStream::pair().expect("a pair of sockets");
        client.set_read_timeout(Some(PATIENCE)).expect("a timeout");
        let (says, said) = channel();
        let changes = Arc::clone(&self.changes);
        let on = Arc::clone(&self.on);
        std::thread::spawn(move || {
            let changer = Changer {
                lines: BufReader::new(desktop.try_clone().expect("a second handle")),
                client: desktop,
            };
            changes.take(changer, &|| on.load(Ordering::SeqCst), &|| {
                // Nobody listens once a test has ended.
                let _ = says.send(changes.says());
            });
        });
        (client, said)
    }
}

fn line(client: &UnixStream) -> String {
    let mut line = String::new();
    BufReader::new(client)
        .read_line(&mut line)
        .expect("the desktop says a line");
    line
}

fn next(said: &Receiver<Option<TrialChanges>>) -> Option<TrialChanges> {
    said.recv_timeout(PATIENCE).expect("the card changes")
}

#[test]
fn a_change_is_told_and_the_card_says_how_it_goes() {
    let trial = Trial::new();
    assert_eq!(trial.changes.says(), None, "the card takes no changes yet");
    let (mut client, said) = trial.taker();
    assert_eq!(next(&said), Some(TrialChanges::default()));

    trial.changes.ask(&TrialAsk::Change {
        text: "A bigger bar".to_string(),
    });
    assert_eq!(
        line(&client),
        "{\"type\":\"trial_asked\",\"asked\":\"change\",\"text\":\"A bigger bar\"}\n"
    );
    assert!(trial.changes.says().expect("it takes changes").changing);

    client.write_all(b"{\"made\":1}\n").expect("it listens");
    assert_eq!(
        next(&said),
        Some(TrialChanges {
            made: 1,
            changing: false,
            note: None
        })
    );
}

#[test]
fn a_taker_that_hangs_up_leaves_a_card_that_takes_none() {
    let trial = Trial::new();
    let (client, said) = trial.taker();
    next(&said);
    client.shutdown(Shutdown::Both).expect("it hangs up");
    assert_eq!(next(&said), None);
}

#[test]
fn the_newest_taker_is_the_one() {
    let trial = Trial::new();
    let (mut first, said) = trial.taker();
    next(&said);
    let (second, said) = trial.taker();
    next(&said);
    assert_eq!(first.read(&mut [0]).expect("the desktop hung up"), 0);
    trial.changes.ask(&TrialAsk::Undo);
    assert_eq!(
        line(&second),
        "{\"type\":\"trial_asked\",\"asked\":\"undo\"}\n"
    );
}

#[test]
fn a_trial_that_ends_hangs_up() {
    let trial = Trial::new();
    let (mut client, said) = trial.taker();
    next(&said);
    trial.changes.end();
    assert_eq!(client.read(&mut [0]).expect("the desktop hung up"), 0);
    assert_eq!(trial.changes.says(), None);
}

#[test]
fn nobody_takes_changes_without_a_trial() {
    let trial = Trial::new();
    trial.on.store(false, Ordering::SeqCst);
    let (client, _said) = trial.taker();
    assert!(line(&client).contains("no shell is being tried"));
}

#[test]
fn a_line_that_says_nothing_of_the_changes_is_refused() {
    let trial = Trial::new();
    let (mut client, said) = trial.taker();
    next(&said);
    client
        .write_all(b"{\"made\":\"one\"}\n")
        .expect("it listens");
    assert!(line(&client).contains("refused"));
    assert_eq!(next(&said), None);
}
