//! Tests for how the launcher's own messages are leveled and written.

use domicile_launch::launcher_log::{notice, threshold, warn};
use domicile_launch::recent_log;
use domicile_log::shown;
use domicile_protocol::{LogLevel, LogLevels, Subsystem};

#[test]
fn errors_alone_show_until_the_session_or_everything_is_turned_up() {
    let quiet = threshold(&LogLevels::default());
    assert!(shown(LogLevel::Error, quiet));
    assert!(!shown(LogLevel::Warn, quiet));

    let everything = threshold(&LogLevels {
        all: Some(LogLevel::Info),
        ..LogLevels::default()
    });
    assert!(shown(LogLevel::Info, everything));
    assert!(!shown(LogLevel::Debug, everything));

    let session = threshold(&LogLevels {
        all: Some(LogLevel::Info),
        subsystems: [(Subsystem::Session, LogLevel::Debug)].into(),
    });
    assert!(shown(LogLevel::Debug, session));

    let elsewhere = threshold(&LogLevels {
        all: None,
        subsystems: [(Subsystem::Input, LogLevel::Trace)].into(),
    });
    assert!(!shown(LogLevel::Warn, elsewhere));
}

#[test]
fn a_notice_shows_at_the_starting_levels() {
    warn("a warning");
    notice("agents have full control");

    let said: Vec<String> = recent_log::kept()
        .into_iter()
        .map(|said| said.message)
        .collect();
    assert_eq!(said, ["agents have full control"]);
}
