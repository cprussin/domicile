use std::path::PathBuf;

use domicile_control::Request;
use domicile_launch::unsaved_capture::unsaved;

#[test]
fn a_capture_run_by_the_desk_that_fails_is_told_on_the_desk() {
    assert_eq!(
        unsaved(&Request::ScreenRecord { scripted: None }, true),
        Some("Your screen recording wasn't saved")
    );
    assert_eq!(
        unsaved(&Request::Screenshot { file: None }, true),
        Some("Your screenshot wasn't saved")
    );
}

#[test]
fn a_capture_typed_in_a_terminal_is_told_there_alone() {
    assert_eq!(
        unsaved(
            &Request::Screenshot {
                file: Some(PathBuf::from("desk.png"))
            },
            false
        ),
        None
    );
}

#[test]
fn another_commands_failure_is_told_in_the_journal_alone() {
    assert_eq!(unsaved(&Request::Theme { to: None }, true), None);
}
