//! What a run knows about its engine's starts.

use std::path::PathBuf;
use std::time::Duration;

use domicile_launch::engine_starts::{flags_chosen, EngineStarts, Verdict};
use domicile_launch::restart::Policy;
use domicile_launch::spawn::Spawn;
use domicile_launch::supervise::{Exit, Running};

/// An "engine" that runs until it is stopped.
fn an_engine() -> Running {
    let mut running = Running::new();
    running
        .start(
            "engine",
            &Spawn {
                program: PathBuf::from("sleep"),
                args: vec!["600".into()],
                env: Vec::new(),
            },
        )
        .expect("sleep starts");
    running
}

/// An engine's exit with status `code`.
fn exit(code: i32) -> Exit {
    Exit {
        what: "engine",
        how: format!("exit status: {code}"),
    }
}

/// Starts an engine that exits with status `code` soon after.
fn starts_and_exits(starts: &EngineStarts, code: i32, chosen: bool) -> Verdict {
    let running = an_engine();
    starts.started(running.handle_on("engine").expect("it is running"));
    starts.exited(&exit(code), &Policy::default(), chosen)
}

/// A policy under which every engine has run long enough.
fn long() -> Policy {
    Policy {
        long_enough: Duration::ZERO,
        ..Policy::default()
    }
}

#[test]
fn an_asked_restart_stops_the_engine_and_is_asked_for_once() {
    let mut running = an_engine();
    let starts = EngineStarts::default();
    starts.started(running.handle_on("engine").expect("it is running"));

    starts.restart().expect("there is an engine to restart");
    let exit = running.until_one_exits();

    assert_eq!(exit.what, "engine");
    assert!(exit.how.contains("15"), "{}", exit.how);
    assert_eq!(
        starts.exited(&exit, &Policy::default(), true),
        Verdict::Asked
    );
    assert_eq!(starts_and_exits(&starts, 1, true), Verdict::Failed);
}

#[test]
fn an_asked_restart_nobody_saw_hides_no_later_failure() {
    let running = an_engine();
    let starts = EngineStarts::default();
    starts.started(running.handle_on("engine").expect("it is running"));
    starts.restart().expect("there is an engine to restart");
    assert_eq!(starts_and_exits(&starts, 1, true), Verdict::Failed);
}

#[test]
fn a_restart_asked_for_twice_is_refused_until_the_next_engine() {
    let running = an_engine();
    let starts = EngineStarts::default();
    assert!(starts.restart().is_err());
    starts.started(running.handle_on("engine").expect("it is running"));
    assert!(starts.restart().is_ok());
    assert!(starts.restart().is_err());
}

#[test]
fn two_early_failures_in_a_row_leave_the_chosen_flags_out() {
    let starts = EngineStarts::default();
    assert_eq!(starts_and_exits(&starts, 1, true), Verdict::Failed);
    assert!(!starts.without_flags());
    assert_eq!(starts_and_exits(&starts, 1, true), Verdict::LeavingOut);
    assert!(starts.without_flags());
    assert_eq!(starts_and_exits(&starts, 1, true), Verdict::Failed);
}

#[test]
fn one_engine_counts_once() {
    let starts = EngineStarts::default();
    starts_and_exits(&starts, 1, true);
    for _ in 0..3 {
        assert_eq!(
            starts.exited(&exit(1), &Policy::default(), true),
            Verdict::Failed
        );
    }
    assert!(!starts.without_flags());
}

#[test]
fn a_start_that_gets_nowhere_counts() {
    let starts = EngineStarts::default();
    for verdict in [Verdict::Failed, Verdict::LeavingOut] {
        let running = an_engine();
        starts.started(running.handle_on("engine").expect("it is running"));
        assert_eq!(starts.stalled(&Policy::default(), true), verdict);
    }
}

#[test]
fn a_compositor_that_gets_nowhere_does_not_lose_a_serving_engine() {
    let running = an_engine();
    let starts = EngineStarts::default();
    starts.started(running.handle_on("engine").expect("it is running"));
    for _ in 0..3 {
        starts.stalled(&long(), true);
    }
    assert!(!starts.without_flags());
    assert!(starts.has_engine());
    assert!(starts.restart().is_ok());
}

#[test]
fn an_engine_that_stalls_and_then_dies_counts_once() {
    let running = an_engine();
    let starts = EngineStarts::default();
    starts.started(running.handle_on("engine").expect("it is running"));
    starts.stalled(&Policy::default(), true);
    assert_eq!(
        starts.exited(&exit(1), &Policy::default(), true),
        Verdict::Failed
    );
    assert!(!starts.without_flags());
    assert!(!starts.has_engine());
}

#[test]
fn a_closed_window_is_no_failure() {
    let starts = EngineStarts::default();
    for _ in 0..3 {
        assert_eq!(starts_and_exits(&starts, 0, true), Verdict::Failed);
    }
    assert!(!starts.without_flags());
}

#[test]
fn a_failure_after_a_long_run_does_not_count() {
    let starts = EngineStarts::default();
    starts_and_exits(&starts, 1, true);
    let running = an_engine();
    starts.started(running.handle_on("engine").expect("it is running"));
    starts.exited(&exit(1), &long(), true);
    starts_and_exits(&starts, 1, true);
    assert!(!starts.without_flags());
}

#[test]
fn with_no_flag_chosen_there_is_nothing_to_leave_out() {
    let starts = EngineStarts::default();
    for _ in 0..4 {
        assert_eq!(starts_and_exits(&starts, 1, false), Verdict::Failed);
    }
    assert_eq!(starts_and_exits(&starts, 69, false), Verdict::CannotDraw);
    assert!(!starts.without_flags());
}

#[test]
fn an_engine_that_cannot_draw_starts_once_more_without_the_flags() {
    let starts = EngineStarts::default();
    assert_eq!(starts_and_exits(&starts, 69, true), Verdict::LeavingOut);
    assert!(starts.without_flags());
    assert_eq!(starts_and_exits(&starts, 69, true), Verdict::CannotDraw);
}

#[test]
fn an_asked_restart_tries_the_flags_again() {
    let running = an_engine();
    let starts = EngineStarts::default();
    starts_and_exits(&starts, 69, true);
    starts.started(running.handle_on("engine").expect("it is running"));
    starts.restart().expect("there is an engine to restart");
    assert!(!starts.without_flags());
}

#[test]
fn the_profile_says_whether_a_flag_is_chosen() {
    let profile = tempfile::tempdir().expect("a directory");
    let at = profile.path().join("Local State");
    let chosen = || flags_chosen(profile.path());
    assert_eq!(chosen(), Ok(false));
    for (kept, flags) in [
        ("{}", false),
        (r#"{"browser":{"enabled_labs_experiments":[]}}"#, false),
        (r#"{"browser":{"enabled_labs_experiments":["a@1"]}}"#, true),
    ] {
        std::fs::write(&at, kept).expect("a file");
        assert_eq!(chosen(), Ok(flags), "{kept}");
    }
    std::fs::write(&at, "{").expect("a file");
    assert!(chosen().is_err());
}
