//! Trying a shell, then keeping it or going back.

use std::cell::RefCell;
use std::path::{Path, PathBuf};

use domicile_control::{ShellTrial, TrialAsk, TrialState};
use domicile_launch::command_socket::{CardPick, CommandError};
use domicile_launch::kept_shell::KeptShells;
use domicile_launch::shell_path::{Shell, ShellFiles};
use domicile_launch::trial::{follow_card, Own, Trials};
use domicile_protocol::ShellPackage;

const HARBOR: &str = "harbor-shell@2.4.0";
const SLATE: &str = "slate-shell@1.0.0";

fn shell(named: &str) -> Shell {
    Shell {
        root: PathBuf::from(format!("/shells/{named}")),
        module: PathBuf::from("shell.js"),
        files: ShellFiles::Directory,
        origins: Vec::new(),
        package: ShellPackage {
            name: Some(named.split('@').next().expect("a name").to_string()),
            ..ShellPackage::unlisted(named)
        },
    }
}

/// A desktop whose config names `mine`, and the shells it was told to serve.
struct Desk {
    trials: Trials,
    served: RefCell<Shell>,
    _state: tempfile::TempDir,
    state: PathBuf,
}

impl Desk {
    fn new() -> Self {
        let scratch = tempfile::tempdir().expect("a directory");
        let state = scratch.path().to_path_buf();
        Self {
            trials: Trials::new(Own::Configured, "mine".into(), Some(kept_in(&state))),
            served: RefCell::new(shell("mine")),
            _state: scratch,
            state,
        }
    }

    fn load(&self, page: &Shell) -> Result<(), String> {
        self.served.replace(page.clone());
        Ok(())
    }

    fn served(&self) -> String {
        self.served.borrow().package.spec.clone()
    }

    fn try_shell(&self, named: &str) {
        self.trials
            .try_shell(
                &shell(named),
                named,
                &|| self.served.borrow().clone(),
                &|page| self.load(page),
            )
            .expect("the engine took it");
    }

    fn keep(&self) -> Result<(), String> {
        self.trials.keep()
    }

    fn go_back(&self) -> Result<(), String> {
        self.trials
            .go_back(&|| Ok(shell("mine")), &|page| self.load(page))
    }

    fn state(&self) -> ShellTrial {
        self.trials.state(&self.served.borrow())
    }

    fn next_start(&self) -> Option<String> {
        kept_in(&self.state).shell().expect("a readable file")
    }
}

fn kept_in(state: &Path) -> KeptShells {
    KeptShells::new(state.to_path_buf(), "mine".to_string())
}

fn trial(state: TrialState, shell: &str, back_to: Option<&str>) -> ShellTrial {
    ShellTrial {
        state,
        shell: shell.to_string(),
        back_to: back_to.map(str::to_string),
    }
}

#[test]
fn the_tried_shell_is_known_by_what_it_runs_as() {
    let desk = Desk::new();
    assert_eq!(desk.trials.trying(), None);
    desk.try_shell(HARBOR);
    assert_eq!(desk.trials.trying().as_deref(), Some(HARBOR));
}

#[test]
fn a_tried_shell_is_served_and_the_next_start_is_as_it_was() {
    let desk = Desk::new();
    assert_eq!(desk.state(), trial(TrialState::Configured, "Mine", None));
    desk.try_shell(HARBOR);
    assert_eq!(desk.served(), HARBOR);
    assert_eq!(
        desk.state(),
        trial(TrialState::Trying, "Harbor", Some("Mine"))
    );
    assert_eq!(desk.next_start(), None);
}

#[test]
fn going_back_serves_the_shell_before_the_trial() {
    let desk = Desk::new();
    desk.try_shell(HARBOR);
    assert_eq!(desk.go_back(), Ok(()));
    assert_eq!(desk.served(), "mine");
    assert_eq!(desk.state(), trial(TrialState::Configured, "Mine", None));
}

#[test]
fn trying_another_shell_during_a_trial_still_goes_back_to_the_first() {
    let desk = Desk::new();
    desk.try_shell(HARBOR);
    desk.try_shell(SLATE);
    assert_eq!(
        desk.state(),
        trial(TrialState::Trying, "Slate", Some("Mine"))
    );
    assert_eq!(desk.go_back(), Ok(()));
    assert_eq!(desk.served(), "mine");
}

#[test]
fn another_version_of_the_same_shell_is_told_apart_by_it() {
    let desk = Desk::new();
    desk.try_shell("harbor-shell@1.0.0");
    desk.keep().expect("a trial is on");
    desk.try_shell("harbor-shell@1.1.0");
    assert_eq!(
        desk.state(),
        trial(TrialState::Trying, "Harbor 1.1.0", Some("Harbor 1.0.0"))
    );
}

#[test]
fn a_shell_that_fails_to_start_is_no_trial() {
    let desk = Desk::new();
    let tried = desk
        .trials
        .try_shell(&shell(HARBOR), HARBOR, &|| shell("mine"), &|_| {
            Err("Shell threw".to_string())
        });
    assert_eq!(tried, Err("Shell threw".to_string()));
    assert_eq!(desk.state().state, TrialState::Configured);
}

#[test]
fn a_kept_shell_runs_from_the_next_start_until_the_user_goes_back() {
    let desk = Desk::new();
    desk.try_shell(HARBOR);
    assert_eq!(desk.keep(), Ok(()));
    assert_eq!(
        desk.state(),
        trial(TrialState::Kept, "Harbor", Some("Mine"))
    );
    assert_eq!(desk.next_start(), Some(HARBOR.to_string()));

    assert_eq!(desk.go_back(), Ok(()));
    assert_eq!(desk.served(), "mine");
    assert_eq!(desk.state(), trial(TrialState::Configured, "Mine", None));
    assert_eq!(desk.next_start(), None);
}

#[test]
fn a_trial_over_a_kept_shell_goes_back_to_the_kept_one() {
    let desk = Desk::new();
    desk.try_shell(HARBOR);
    desk.keep().expect("a trial is on");
    desk.try_shell(SLATE);
    assert_eq!(
        desk.state(),
        trial(TrialState::Trying, "Slate", Some("Harbor"))
    );
    assert_eq!(desk.go_back(), Ok(()));
    assert_eq!(desk.served(), HARBOR);
    assert_eq!(desk.state().state, TrialState::Kept);
    assert_eq!(desk.next_start(), Some(HARBOR.to_string()));
}

#[test]
fn keeping_the_configured_shell_is_not_keeping_another() {
    let desk = Desk::new();
    desk.try_shell(HARBOR);
    desk.keep().expect("a trial is on");
    desk.try_shell("mine");
    desk.keep().expect("a trial is on");
    assert_eq!(desk.state(), trial(TrialState::Configured, "Mine", None));
    assert_eq!(desk.next_start(), None);
}

#[test]
fn keeping_or_going_back_with_nothing_tried_says_so() {
    let desk = Desk::new();
    assert_eq!(
        desk.keep(),
        Err("no shell is being tried, so there is none to keep".to_string())
    );
    assert_eq!(
        desk.go_back(),
        Err("the desktop is on its own shell already".to_string())
    );
}

#[test]
fn a_configured_shell_that_does_not_build_leaves_the_kept_one() {
    let desk = Desk::new();
    desk.try_shell(HARBOR);
    desk.keep().expect("a trial is on");
    let back = desk
        .trials
        .go_back(&|| Err("it did not build".to_string()), &|_| {
            panic!("nothing to load")
        });
    assert_eq!(back, Err("it did not build".to_string()));
    assert_eq!(desk.state().state, TrialState::Kept);
    assert_eq!(desk.next_start(), Some(HARBOR.to_string()));
}

#[test]
fn a_part_that_crashes_during_a_trial_comes_back_on_the_shell_before_it() {
    // The tried shell may be what crashed it.
    let desk = Desk::new();
    desk.try_shell(HARBOR);
    assert_eq!(desk.trials.crashed(), Some(shell("mine")));
    assert_eq!(desk.trials.crashed(), None);
    desk.load(&shell("mine"))
        .expect("a stand-in takes any shell");
    assert_eq!(desk.state().state, TrialState::Configured);
}

#[test]
fn a_shell_is_kept_or_its_crash_goes_back_but_never_both() {
    for _ in 0..300 {
        let desk = Desk::new();
        desk.try_shell(HARBOR);
        let trials = &desk.trials;
        let ready = std::sync::Barrier::new(2);
        let (kept, back) = std::thread::scope(|both| {
            let keeps = both.spawn(|| {
                ready.wait();
                trials.keep()
            });
            ready.wait();
            let back = trials.crashed();
            (keeps.join().expect("it keeps or says why not"), back)
        });
        assert_eq!(kept.is_ok(), back.is_none(), "{kept:?}, {back:?}");
        assert_eq!(kept.is_ok(), desk.next_start().is_some());
    }
}

#[test]
fn a_trial_stays_on_when_the_shell_before_it_does_not_load_after_a_crash() {
    let desk = Desk::new();
    desk.try_shell(HARBOR);
    let failed = desk
        .trials
        .back_after_a_crash(&|_| Err("no answer".to_string()));
    assert_eq!(failed, Err("no answer".to_string()));
    assert_eq!(
        desk.state(),
        trial(TrialState::Trying, "Harbor", Some("Mine"))
    );
    let back = || desk.trials.back_after_a_crash(&|page| desk.load(page));
    assert_eq!(back(), Ok(true));
    assert_eq!(desk.served(), "mine");
    assert_eq!(desk.state().state, TrialState::Configured);
    assert_eq!(back(), Ok(false));
}

#[test]
fn an_edit_to_the_config_is_what_a_trial_goes_back_to() {
    let desk = Desk::new();
    desk.try_shell(HARBOR);
    let edited = shell("mine-edited");
    desk.trials
        .rebuilt(Own::Configured, &edited, &|_| panic!("the trial is served"))
        .expect("nothing to fail");
    assert_eq!(desk.served(), HARBOR);
    assert_eq!(desk.go_back(), Ok(()));
    assert_eq!(desk.served(), "mine-edited");
}

#[test]
fn an_edit_to_the_config_shows_at_once_on_the_configured_shell_alone() {
    let desk = Desk::new();
    let edit = |to: &str| {
        desk.trials
            .rebuilt(Own::Configured, &shell(to), &|page| desk.load(page))
            .expect("a stand-in takes any shell");
        desk.served()
    };
    assert_eq!(edit("mine-edited"), "mine-edited");
    desk.try_shell(HARBOR);
    desk.keep().expect("a trial is on");
    assert_eq!(edit("mine-again"), HARBOR);
}

#[test]
fn loading_a_shell_by_name_ends_a_trial() {
    let desk = Desk::new();
    desk.try_shell(HARBOR);
    desk.trials
        .load(&shell(SLATE), &|page| desk.load(page))
        .expect("a stand-in takes any shell");
    assert_eq!(desk.state(), trial(TrialState::Configured, "Slate", None));
}

#[test]
fn a_desktop_started_on_a_shell_by_name_keeps_one_for_the_run_alone() {
    let trials = Trials::new(Own::Configured, "mine".into(), None);
    let load = |_: &Shell| Ok(());
    trials
        .try_shell(&shell(HARBOR), HARBOR, &|| shell("mine"), &load)
        .expect("a stand-in takes any shell");
    assert_eq!(trials.keep(), Ok(()));
    assert_eq!(trials.state(&shell(HARBOR)).state, TrialState::Kept);
    assert_eq!(trials.go_back(&|| Ok(shell("mine")), &load), Ok(()));
}

#[test]
fn a_kept_shell_that_does_not_build_starts_the_configured_one_this_time() {
    let state = tempfile::tempdir().expect("a directory");
    let kept = kept_in(state.path());
    kept.keep(HARBOR).expect("writable");
    let trials = Trials::new(Own::Kept, "mine".into(), Some(kept));
    trials.kept_did_not_start();
    assert_eq!(trials.state(&shell("mine")).state, TrialState::Configured);
    // It may have been offline, so the next start tries it again.
    assert_eq!(kept_in(state.path()).shell(), Ok(Some(HARBOR.to_string())));
}

#[test]
fn a_shell_is_shown_by_a_name_a_person_reads() {
    let shown = |name: Option<&str>, spec: &str| {
        let named = Shell {
            package: ShellPackage {
                name: name.map(str::to_string),
                ..ShellPackage::unlisted(spec)
            },
            ..shell("any")
        };
        Trials::new(Own::Configured, "mine".into(), None)
            .state(&named)
            .shell
    };
    assert_eq!(shown(Some("@domicile-desktop/manganese"), "x"), "Manganese");
    assert_eq!(shown(Some("harbor-shell"), "x"), "Harbor");
    assert_eq!(shown(Some("shell-simple"), "x"), "Simple");
    assert_eq!(shown(Some("cozy-green-library"), "x"), "Cozy green library");
    assert_eq!(shown(Some("shell"), "x"), "Shell");
    assert_eq!(shown(None, "/home/me/my-desktop"), "My desktop");
    assert_eq!(shown(None, "/home/me/my-desktop/shell.js"), "My desktop");
    assert_eq!(shown(None, "slate-shell@1.0.0"), "Slate");
    assert_eq!(shown(None, "github:me/slate-shell"), "Slate");
}

/// What [`follow_card`] did with cards that closed as `closed`, in order, while
/// the trial is `on`.
fn followed(closed: &[CardPick], kept: Result<(), String>, on: bool) -> Vec<String> {
    let did = RefCell::new(Vec::new());
    let mut cards = closed.iter();
    let cards = RefCell::new(&mut cards);
    follow_card(
        &|| {
            Ok(cards
                .borrow_mut()
                .next()
                .expect("no more cards are shown")
                .clone())
        },
        &|| {
            did.borrow_mut().push("keep".to_string());
            kept.clone()
        },
        &|| {
            did.borrow_mut().push("back".to_string());
            Ok(())
        },
        &|what| did.borrow_mut().push(format!("{what:?}")),
        &|| on,
        &|why| did.borrow_mut().push(why.to_string()),
    )
    .expect("the engine shows every card");
    did.into_inner()
}

#[test]
fn the_card_keeps_the_shell_or_goes_back_as_the_user_picks() {
    assert_eq!(followed(&[CardPick::Keep], Ok(()), true), ["keep"]);
    assert_eq!(followed(&[CardPick::Back], Ok(()), true), ["back"]);
    assert!(followed(&[CardPick::Hidden], Ok(()), true).is_empty());
}

#[test]
fn a_pick_that_fails_says_why_and_shows_the_card_again() {
    assert_eq!(
        followed(
            &[CardPick::Keep, CardPick::Back],
            Err("the disk is full".to_string()),
            true
        ),
        ["keep", "the disk is full", "back"]
    );
}

#[test]
fn a_pick_on_a_trial_that_just_ended_does_nothing_more() {
    let over = Err("no shell is being tried".to_string());
    assert_eq!(followed(&[CardPick::Keep], over, false), ["keep"]);
}

#[test]
fn the_card_comes_back_after_a_change_while_the_trial_is_on() {
    let bigger = CardPick::Asks(TrialAsk::Change {
        text: "Make the bar bigger".to_string(),
    });
    let asked = r#"Change { text: "Make the bar bigger" }"#;
    assert_eq!(
        followed(
            &[
                bigger.clone(),
                CardPick::Asks(TrialAsk::Undo),
                CardPick::Back
            ],
            Ok(()),
            true
        ),
        [asked, "Undo", "back"]
    );
    assert_eq!(followed(&[bigger], Ok(()), false), [asked]);
}

#[test]
fn an_engine_that_shows_no_card_says_so() {
    let gone = CommandError::NoAnswer {
        path: "command.sock".to_string(),
    };
    let shown = follow_card(
        &|| Err(gone.clone()),
        &|| panic!("nothing was picked"),
        &|| panic!("nothing was picked"),
        &|_| panic!("nothing was picked"),
        &|| panic!("nothing was picked"),
        &|_| panic!("nothing was picked"),
    );
    assert_eq!(shown, Err(gone));
}
