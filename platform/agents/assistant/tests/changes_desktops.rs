//! Changing the desktop the user is trying, from the card over it. A stand-in
//! `domicile take-changes` is the card.

#[expect(dead_code, reason = "shared with the other tests")]
mod stand_ins;

use std::fs::{File, OpenOptions};
use std::io::Write;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::process::Command;
use std::sync::{mpsc, Arc, Mutex};
use std::thread;

use serde_json::{json, Value};

use domicile_assistant::account::Accounts;
use domicile_assistant::desktops::Desktops;
use domicile_assistant::maker::{Job, Maker};
use domicile_assistant::showing::{self, Showing};
use domicile_assistant::state::{Phase, Who};
use domicile_assistant::talk::{End, Purpose, Talk};
use domicile_assistant::tryout::{Tried, Tries};
use domicile_assistant::turn::Request;
use stand_ins::{calls, no_phone, says, until, OpenAi, Pocket, Tools};
use tempfile::TempDir;

const CARD: &str = "#!/bin/sh
exec 3<&0
cat <&3 >>says &
exec cat asks
";

/// What the user sees: each `src/index.tsx` shown.
#[derive(Clone, Default)]
struct Screen(Arc<Mutex<Vec<String>>>);

impl Tries for Screen {
    fn try_out(&self, project: &Path) -> Result<Tried, String> {
        match look(project).contains("oops") {
            true => Err("line 1: oops".into()),
            false => Ok(Tried {
                errors: Vec::new(),
                picture: stand_ins::picture(),
            }),
        }
    }

    fn show(&self, project: &Path) -> Result<(), String> {
        self.0.lock().unwrap().push(look(project));
        Ok(())
    }
}

fn look(project: &Path) -> String {
    std::fs::read_to_string(project.join("src/index.tsx")).unwrap()
}

struct Desk {
    dir: TempDir,
    openai: OpenAi,
    talk: Arc<Talk<Pocket, Maker<Tools, Screen>>>,
    screen: Screen,
    /// The user's side of the card.
    card: Option<File>,
}

impl Desk {
    /// One where the assistant made “harbor”, colored `blue`, and shows it.
    fn on_harbor() -> Desk {
        let dir = tempfile::tempdir().unwrap();
        let script = dir.path().join("domicile");
        std::fs::write(&script, CARD).unwrap();
        std::fs::set_permissions(&script, PermissionsExt::from_mode(0o755)).unwrap();
        assert!(Command::new("mkfifo")
            .arg(dir.path().join("asks"))
            .status()
            .unwrap()
            .success());
        let home = dir.path().to_path_buf();
        let domicile = Arc::new(move || {
            let mut command = Command::new(&script);
            command.current_dir(&home);
            command
        });
        let desktops = Desktops::at(dir.path().join("desktops"), dir.path().join("answers.json"));
        let (asks, asked) = mpsc::channel();
        let showing = Showing::new(domicile, desktops.clone(), asks);
        let screen = Screen::default();
        let openai = OpenAi::started();
        let talk = Talk::new(
            Accounts::new(Pocket::signed_in(3600), openai.endpoints.clone()),
            Box::new({
                let (showing, screen) = (Arc::clone(&showing), screen.clone());
                move |purpose| {
                    let job = match purpose {
                        Purpose::Asked { .. } => Job::Any(Tools::default()),
                        Purpose::Change { desktop } => Job::Change(desktop.into()),
                    };
                    let end: End = Box::new(|| {});
                    let showing = Arc::clone(&showing);
                    Ok((
                        end,
                        Maker::new(job, screen.clone(), desktops.clone(), showing),
                    ))
                }
            }),
            no_phone(),
            Box::new(|| {}),
        );
        thread::spawn({
            let (talk, screen) = (Arc::clone(&talk), screen.clone());
            let tries: Arc<dyn Fn() -> Screen + Send + Sync> = Arc::new(move || screen.clone());
            move || showing::serve(asked, &talk, &showing, &tries)
        });
        until("the sign-in is read", || {
            matches!(talk.state().account, Who::SignedIn { .. }).then_some(())
        });
        let mut desk = Desk {
            dir,
            openai,
            talk,
            screen,
            card: None,
        };
        desk.openai.thinks(&[
            writes("blue"),
            calls("t", "try_desktop", harbor()),
            calls("s", "show_desktop", harbor()),
        ]);
        // The second model, on showing it.
        desk.openai.thinks(&[says("ALLOW")]);
        desk.openai.thinks(&[says("It is by the sea.")]);
        desk.talk.ask(Request {
            text: "Make me a harbor".into(),
            programs: true,
            model: Some("theirs".into()),
            ..Request::default()
        });
        desk.idles();
        desk.card = Some(
            OpenOptions::new()
                .write(true)
                .open(desk.dir.path().join("asks"))
                .unwrap(),
        );
        desk
    }

    fn idles(&self) {
        until("the turn ends", || {
            (self.openai.has_answered() && self.talk.state().phase == Phase::Idle).then_some(())
        });
    }

    fn asks(&mut self, what: Value) {
        writeln!(self.card.as_mut().unwrap(), "{what}").unwrap();
    }

    /// The `count`th thing the card says.
    fn says(&self, count: usize) -> Value {
        until("the card says it", || {
            let said = std::fs::read_to_string(self.dir.path().join("says")).ok()?;
            let line = said.split_inclusive('\n').nth(count - 1)?;
            line.ends_with('\n')
                .then(|| serde_json::from_str(line).unwrap())
        })
    }

    fn seen(&self) -> Vec<String> {
        self.screen.0.lock().unwrap().clone()
    }

    /// What harbor's file says now.
    fn file(&self) -> String {
        look(&self.dir.path().join("desktops/harbor"))
    }

    /// The last question the model got.
    fn question(&self) -> Value {
        self.openai.asked().last().unwrap().json()
    }
}

fn harbor() -> Value {
    json!({"desktop": "harbor"})
}

fn writes(color: &str) -> Value {
    let files = json!([{"path": "src/index.tsx", "text": color}]);
    calls(
        color,
        "write_desktop",
        json!({"desktop": "harbor", "files": files}),
    )
}

fn change(text: &str) -> Value {
    json!({"asked": "change", "text": text})
}

fn note(made: u32, note: Option<&str>) -> Value {
    json!({"made": made, "changing": false, "note": note})
}

/// The model making it `color` and showing that.
fn thinks_it(desk: &Desk, color: &str) {
    desk.openai.thinks(&[
        writes(color),
        calls("t", "try_desktop", harbor()),
        calls("s", "show_desktop", harbor()),
    ]);
    desk.openai.thinks(&[says("There.")]);
}

#[test]
fn a_change_is_made_and_shown_and_undo_takes_it_back() {
    let mut desk = Desk::on_harbor();
    thinks_it(&desk, "red");
    desk.asks(change("Make it red"));
    assert_eq!(desk.says(1), note(1, None));
    thinks_it(&desk, "green");
    desk.asks(change("No, green"));
    assert_eq!(desk.says(2), note(2, None));

    let question = desk.question();
    assert_eq!(question["model"], "theirs");
    assert!(question["input"].to_string().contains("No, green"));
    assert!(!question["tools"].to_string().contains("\"exec\""));

    desk.asks(json!({"asked": "undo"}));
    assert_eq!(desk.says(3), note(1, None));
    desk.asks(json!({"asked": "undo"}));
    assert_eq!(desk.says(4), note(0, None));
    desk.asks(json!({"asked": "undo"}));
    assert_eq!(desk.says(5), note(0, None));
    assert_eq!(desk.seen(), ["blue", "red", "green", "red", "blue"]);
    assert_eq!(desk.file(), "blue");
}

#[test]
fn a_change_that_does_not_run_is_taken_back() {
    let mut desk = Desk::on_harbor();
    desk.openai
        .thinks(&[writes("oops"), calls("t", "try_desktop", harbor())]);
    desk.openai.thinks(&[says("I couldn't.")]);
    desk.asks(change("Make it sing"));
    assert_eq!(
        desk.says(1),
        note(0, Some("That change didn't work, so I took it back."))
    );
    assert_eq!(desk.file(), "blue");
    assert_eq!(desk.seen(), ["blue"]);

    // The model learns that with the next thing asked.
    thinks_it(&desk, "red");
    desk.asks(change("Then make it red"));
    desk.says(2);
    assert!(desk.question()["input"]
        .to_string()
        .contains("back to what the user sees"));
}

#[test]
fn a_change_that_changes_nothing_says_why() {
    let mut desk = Desk::on_harbor();
    desk.openai.thinks(&[says("It is as blue as it gets.")]);
    desk.asks(change("Bluer"));
    assert_eq!(desk.says(1), note(0, Some("It is as blue as it gets.")));

    desk.openai.answers(
        429,
        json!({"error": {"code": "subscription_sharing_usage_limit_exceeded", "message": "x"}}),
    );
    desk.asks(change("Bluer still"));
    let said = desk.says(2);
    assert!(said["note"].as_str().unwrap().contains("limit"), "{said}");
}

#[test]
fn stop_gives_a_change_up() {
    let mut desk = Desk::on_harbor();
    desk.openai.thinks(&[writes("red")]);
    // It thinks on after that.
    desk.asks(change("Make it red"));
    until("it is half changed", || {
        (desk.file() == "red").then_some(())
    });
    desk.asks(json!({"asked": "stop"}));
    // Its next words end the wait for them.
    desk.openai.thinks(&[says("Next")]);
    assert_eq!(desk.says(1), note(0, None));
    assert_eq!(desk.file(), "blue");
}

#[test]
fn keeping_it_or_going_back_gives_a_change_up() {
    let mut desk = Desk::on_harbor();
    desk.openai.thinks(&[writes("red")]);
    desk.asks(change("Make it red"));
    until("it is half changed", || {
        (desk.file() == "red").then_some(())
    });
    desk.card = None;
    until("the turn ends", || {
        (desk.talk.state().phase == Phase::Idle).then_some(())
    });
    desk.openai.thinks(&[says("Next")]);
    until("the files are as the user kept them", || {
        (desk.file() == "blue").then_some(())
    });
}

/// The user moved on, and the desktop they are on can't ask them anything.
#[test]
fn a_change_answers_no_to_what_waits() {
    let mut desk = Desk::on_harbor();
    desk.openai.thinks(&[
        writes("red"),
        calls("t", "try_desktop", harbor()),
        calls("s", "show_desktop", harbor()),
    ]);
    // Writing over what they see is judged too.
    desk.openai.thinks(&[says("ALLOW")]);
    desk.openai.thinks(&[says("ASK")]);
    desk.talk.ask(Request {
        text: "Make it red".into(),
        programs: true,
        ..Request::default()
    });
    until("it asks", || {
        (desk.talk.state().phase == Phase::Asking).then_some(())
    });
    desk.openai.thinks(&[says("All right.")]);
    thinks_it(&desk, "green");
    desk.asks(change("Green, rather"));
    assert_eq!(desk.says(1), note(1, None));
    assert_eq!(desk.seen(), ["blue", "green"]);
}
