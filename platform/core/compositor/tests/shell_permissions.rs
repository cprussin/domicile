//! A shell is held to the permissions its package lists.
//!
//! `domicile_host::permissions`' tests cover which message needs which. These
//! check that the compositor asks before it acts, and before it tells.

mod running;

use std::io::{BufReader, Write};
use std::os::unix::net::UnixStream;
use std::time::Duration;

use domicile_protocol::{
    ChromeMessage, HostMessage, Permission, Settled, ShellAnswer, ShellPackage,
    ShellPermissionChange, ShellQuestion, SystemErrorKind, SystemReply, SystemRequest,
    PROTOCOL_VERSION,
};
use test_chrome::{hear, say};

use crate::running::Compositor;

const A_DESK: &str = r#"{ "output": { "displays": [{ "name": "left", "size": [1920, 1080] }] } }"#;

/// Longer than any answer takes; only a failure waits it out.
const AS_LONG_AS_AN_ANSWER_TAKES: Duration = Duration::from_secs(10);

/// A page whose browser says which shell it runs.
struct Page {
    heard: BufReader<UnixStream>,
    said: UnixStream,
}

impl Page {
    fn running(compositor: &Compositor, permissions: Option<Vec<Permission>>) -> Page {
        Page::running_a(
            compositor,
            ShellPackage {
                spec: "a-shell@1.0.0".into(),
                name: None,
                bundled: true,
                permissions,
                reasons: Default::default(),
            },
        )
    }

    /// A connection that says no `hello`, as the launcher's.
    fn connected(compositor: &Compositor) -> Page {
        let said = UnixStream::connect(compositor.socket()).expect("the compositor's socket");
        said.set_read_timeout(Some(AS_LONG_AS_AN_ANSWER_TAKES))
            .expect("a read that can time out");
        Page {
            heard: BufReader::new(said.try_clone().expect("a second handle")),
            said,
        }
    }

    fn running_a(compositor: &Compositor, shell: ShellPackage) -> Page {
        let mut page = Page::connected(compositor);
        page.say(&ChromeMessage::Hello {
            protocol_version: PROTOCOL_VERSION,
            checked: false,
            shell: Some(shell),
        });
        page
    }

    fn say(&mut self, message: &ChromeMessage) {
        say(&mut self.said, message).expect("the socket takes a message");
    }

    /// The next message `wanted` takes, skipping others.
    fn hears<T>(&mut self, mut wanted: impl FnMut(&HostMessage) -> Option<T>) -> T {
        loop {
            let message = hear(&mut self.heard)
                .expect("a message")
                .expect("the compositor stays");
            if let Some(found) = wanted(&message) {
                return found;
            }
        }
    }

    /// Everything heard up to the reply to a call the page makes now, and it.
    fn asked(&mut self, request: SystemRequest) -> (Vec<HostMessage>, SystemReply) {
        self.say(&ChromeMessage::SystemRequest { id: 1, request });
        let mut before = Vec::new();
        loop {
            match hear(&mut self.heard)
                .expect("a message")
                .expect("the compositor stays")
            {
                HostMessage::SystemReply { id: 1, reply } => return (before, reply),
                other => before.push(other),
            }
        }
    }
}

fn the_home() -> SystemRequest {
    SystemRequest::Stat { path: ".".into() }
}

#[test]
fn a_shell_whose_hello_cannot_be_read_may_do_nothing() {
    // One from an engine that knows a permission this build does not. Its page
    // is still there to ask for things.
    let compositor = Compositor::started_with(A_DESK);
    let mut page = Page::running(&compositor, None);
    writeln!(
        page.said,
        r#"{{"type":"hello","protocol_version":{PROTOCOL_VERSION},"checked":false,"shell":{{"spec":"a-shell","permissions":["later"]}}}}"#
    )
    .expect("the socket takes a line");

    let (_, reply) = page.asked(the_home());
    let SystemReply::Failed { error } = reply else {
        panic!("read the home: {reply:?}");
    };
    assert_eq!(error.kind, SystemErrorKind::PermissionDenied);
}

#[test]
fn a_shell_reads_files_only_when_its_package_lists_them() {
    let compositor = Compositor::started_with(A_DESK);

    let (_, reply) = Page::running(&compositor, Some(vec![])).asked(the_home());
    let SystemReply::Failed { error } = reply else {
        panic!("the shell read a file it did not list: {reply:?}");
    };
    assert_eq!(error.kind, SystemErrorKind::PermissionDenied);
    compositor.wait_for_log(r#"a-shell@1.0.0 needs "files""#);

    let listed = Some(vec![Permission::Files]);
    let (_, reply) = Page::running(&compositor, listed).asked(the_home());
    assert!(matches!(reply, SystemReply::Stat { .. }), "{reply:?}");
}

#[test]
fn a_shell_with_no_list_is_refused_nothing() {
    let compositor = Compositor::started_with(A_DESK);
    let (_, reply) = Page::running(&compositor, None).asked(the_home());
    assert!(matches!(reply, SystemReply::Stat { .. }), "{reply:?}");
}

/// The catch-up after `hello`; `chrome_hub`'s tests cover the broadcasts.
#[test]
fn a_shell_is_caught_up_only_on_what_its_package_lists() {
    let compositor = Compositor::started_with(A_DESK);
    let portals = |heard: &[HostMessage]| {
        heard
            .iter()
            .filter(|message| matches!(message, HostMessage::PortalRequests { .. }))
            .count()
    };
    let files = Permission::Files;

    let mut without = Page::running(&compositor, Some(vec![files]));
    let mut with = Page::running(&compositor, Some(vec![files, Permission::AppRequests]));
    assert_eq!(portals(&without.asked(the_home()).0), 0);
    assert_eq!(portals(&with.asked(the_home()).0), 1);
}

/// A shell the user installed, which lists what they are asked about.
fn harbor() -> ShellPackage {
    ShellPackage {
        spec: "github:harbor/shell".into(),
        name: Some("Harbor".into()),
        bundled: false,
        permissions: Some(vec![Permission::ClipboardHistory, Permission::Files]),
        reasons: [(Permission::Files, "For your notes".into())].into(),
    }
}

fn wants(permission: Permission) -> ChromeMessage {
    ChromeMessage::SystemRequest {
        id: 2,
        request: SystemRequest::AskPermission {
            permission,
            reason: Some("For the clipboard list".into()),
        },
    }
}

fn question(message: &HostMessage) -> Option<ShellQuestion> {
    match message {
        HostMessage::AskAboutShell { question } => question.clone(),
        _ => None,
    }
}

fn permitted(message: &HostMessage) -> Option<bool> {
    match message {
        HostMessage::SystemReply {
            id: 2,
            reply: SystemReply::Permitted { allowed },
        } => Some(*allowed),
        _ => None,
    }
}

/// The answer reaches the browser first, so a page told yes can go ahead, and
/// the page hears what it was not told before.
#[test]
fn a_shell_uses_what_the_user_lets_it_as_soon_as_they_do() {
    let compositor = Compositor::started_with(A_DESK);
    let mut page = Page::running_a(&compositor, harbor());
    page.say(&wants(Permission::ClipboardHistory));
    let question = page.hears(question);
    assert_eq!(question.name, "Harbor");
    assert_eq!(question.permissions[0].permission, "clipboard-history");

    page.say(&ChromeMessage::AnswerAboutShell {
        id: question.id,
        answer: ShellAnswer::Agreed {
            allowed: vec!["clipboard-history".into()],
        },
    });
    let allowed = page.hears(|message| match message {
        HostMessage::ShellPermissions { allowed } => {
            allowed.clone().filter(|allowed| !allowed.is_empty())
        }
        HostMessage::SystemReply { .. } => panic!("the page was told before the browser"),
        _ => None,
    });
    assert_eq!(allowed, [Permission::ClipboardHistory]);
    // The clipboard's history comes from another thread, so in either order.
    let mut told = None;
    let mut caught_up = false;
    while told.is_none() || !caught_up {
        page.hears(|message| {
            told = told.or(permitted(message));
            caught_up |= matches!(message, HostMessage::Clipboard { .. });
            Some(())
        });
    }
    assert_eq!(told, Some(true));

    let (_, reply) = page.asked(SystemRequest::Permissions);
    assert_eq!(
        reply,
        SystemReply::Permissions {
            allowed: Some(vec![Permission::ClipboardHistory])
        }
    );
}

#[test]
fn a_shell_the_user_refused_is_told_no_and_stays_refused() {
    let compositor = Compositor::started_with(A_DESK);
    let mut page = Page::running_a(&compositor, harbor());
    page.say(&wants(Permission::Files));
    let id = page.hears(question).id;
    page.say(&ChromeMessage::AnswerAboutShell {
        id,
        answer: ShellAnswer::Declined,
    });
    assert!(!page.hears(permitted));

    // Another page of the same shell hears it at once.
    let mut page = Page::running_a(&compositor, harbor());
    page.say(&wants(Permission::Files));
    assert!(!page.hears(|message| {
        assert_eq!(question(message), None, "the user was asked again");
        permitted(message)
    }));
    let (_, reply) = page.asked(the_home());
    assert!(matches!(reply, SystemReply::Failed { .. }), "{reply:?}");
}

#[test]
fn a_shell_may_not_ask_for_what_its_package_does_not_list() {
    let compositor = Compositor::started_with(A_DESK);
    let mut page = Page::running_a(&compositor, harbor());
    let (heard, reply) = page.asked(SystemRequest::AskPermission {
        permission: Permission::Programs,
        reason: None,
    });
    let SystemReply::Failed { error } = reply else {
        panic!("the user was asked: {reply:?}");
    };
    assert_eq!(error.kind, SystemErrorKind::PermissionDenied);
    assert_eq!(heard.iter().find_map(question), None);
}

#[test]
fn a_question_goes_when_the_page_that_asked_does() {
    let compositor = Compositor::started_with(A_DESK);
    let mut other = Page::running_a(&compositor, harbor());
    let mut page = Page::running_a(&compositor, harbor());
    page.say(&wants(Permission::Files));
    other.hears(question);
    drop(page);
    other.hears(|message| {
        matches!(message, HostMessage::AskAboutShell { question: None }).then_some(())
    });
}

fn may_run(message: &HostMessage) -> Option<Settled> {
    match message {
        HostMessage::ShellMayRun { answer } => Some(*answer),
        _ => None,
    }
}

fn to_run(shell: ShellPackage) -> ChromeMessage {
    ChromeMessage::AskToRunShell {
        shell,
        starting: false,
    }
}

#[test]
fn a_new_shell_runs_once_the_user_agrees_with_what_they_left_on() {
    let compositor = Compositor::started_with(A_DESK);
    let mut desk = Page::running(&compositor, None);
    let mut launcher = Page::connected(&compositor);
    launcher.say(&to_run(harbor()));
    let question = desk.hears(question);
    assert!(question.first_use);
    let asked: Vec<_> = question
        .permissions
        .iter()
        .map(|asked| (asked.permission.as_str(), asked.reason.as_deref()))
        .collect();
    assert_eq!(
        asked,
        [
            ("clipboard-history", None),
            ("files", Some("For your notes"))
        ]
    );

    desk.say(&ChromeMessage::AnswerAboutShell {
        id: question.id,
        answer: ShellAnswer::Agreed {
            allowed: vec!["files".into()],
        },
    });
    assert_eq!(launcher.hears(may_run), Settled::Agreed);
    let (_, reply) = Page::running_a(&compositor, harbor()).asked(SystemRequest::Permissions);
    assert_eq!(
        reply,
        SystemReply::Permissions {
            allowed: Some(vec![Permission::Files])
        }
    );

    // The next time, nobody is asked.
    let mut launcher = Page::connected(&compositor);
    launcher.say(&to_run(harbor()));
    assert_eq!(launcher.hears(may_run), Settled::Agreed);
}

#[test]
fn a_question_goes_when_the_launcher_gives_up() {
    let compositor = Compositor::started_with(A_DESK);
    let mut desk = Page::running(&compositor, None);
    let mut launcher = Page::connected(&compositor);
    launcher.say(&to_run(harbor()));
    desk.hears(question);
    drop(launcher);
    desk.hears(|message| {
        matches!(message, HostMessage::AskAboutShell { question: None }).then_some(())
    });
}

#[test]
fn an_answer_outlives_the_desktop() {
    let state = tempfile::tempdir().expect("a state directory");
    let kept = [("XDG_STATE_HOME", state.path().to_str().expect("UTF-8"))];
    {
        let compositor = Compositor::started_with_env(A_DESK, None, &kept);
        let mut page = Page::running_a(&compositor, harbor());
        page.say(&wants(Permission::Files));
        let id = page.hears(question).id;
        page.say(&ChromeMessage::AnswerAboutShell {
            id,
            answer: ShellAnswer::Agreed {
                allowed: vec!["files".into()],
            },
        });
        assert!(page.hears(permitted));
    }

    let compositor = Compositor::started_with_env(A_DESK, None, &kept);
    let mut page = Page::running_a(&compositor, harbor());
    let (_, reply) = page.asked(SystemRequest::Permissions);
    assert_eq!(
        reply,
        SystemReply::Permissions {
            allowed: Some(vec![Permission::Files])
        }
    );
}

/// Whoever is at a locked desk may not be its user.
#[test]
fn nothing_is_asked_while_the_desk_is_locked() {
    let compositor = Compositor::started_with(A_DESK);
    let mut page = Page::running_a(&compositor, harbor());
    page.say(&wants(Permission::Files));
    page.hears(question);
    page.say(&ChromeMessage::Lock);
    page.hears(|message| {
        matches!(message, HostMessage::AskAboutShell { question: None }).then_some(())
    });
    let (_, reply) = page.asked(SystemRequest::AskPermission {
        permission: Permission::ClipboardHistory,
        reason: None,
    });
    let SystemReply::Failed { error } = reply else {
        panic!("the user was asked: {reply:?}");
    };
    assert_eq!(error.kind, SystemErrorKind::Locked);
}

/// Settings asks on a connection of its own, and a change reaches the running
/// shell at once.
#[test]
fn settings_lists_the_shells_and_changes_what_one_may_use() {
    let compositor = Compositor::started_with(A_DESK);
    let mut page = Page::running_a(&compositor, harbor());
    page.say(&wants(Permission::Files));
    let id = page.hears(question).id;
    page.say(&ChromeMessage::AnswerAboutShell {
        id,
        answer: ShellAnswer::Agreed {
            allowed: vec!["files".into()],
        },
    });
    assert!(page.hears(permitted));

    let files_of_harbor = |message: &HostMessage| match message {
        HostMessage::KnownShells { shells } => {
            let harbor = &shells[0];
            assert_eq!(harbor.name.as_deref(), Some("Harbor"));
            assert!(harbor.running);
            harbor
                .permissions
                .iter()
                .find(|switch| switch.permission == Permission::Files)
                .map(|switch| switch.allowed)
        }
        _ => None,
    };
    let mut settings = Page::connected(&compositor);
    settings.say(&ChromeMessage::WhichShells);
    assert!(settings.hears(files_of_harbor));

    let mut settings = Page::connected(&compositor);
    settings.say(&ChromeMessage::SetShellPermission {
        change: ShellPermissionChange {
            shell: harbor().spec,
            permission: Permission::Files,
            allowed: false,
        },
    });
    let refused = settings.hears(|message| match message {
        HostMessage::ShellPermissionSet { refused } => Some(refused.clone()),
        _ => None,
    });
    assert_eq!(refused, None);
    page.hears(|message| match message {
        HostMessage::ShellPermissions { allowed } => {
            allowed.as_ref().filter(|a| a.is_empty()).map(|_| ())
        }
        _ => None,
    });
    let (_, reply) = page.asked(the_home());
    assert!(matches!(reply, SystemReply::Failed { .. }), "{reply:?}");
}
