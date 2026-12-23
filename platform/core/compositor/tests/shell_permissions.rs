//! A shell is held to the permissions its package lists.
//!
//! `domicile_host::permissions`' tests cover which message needs which. These
//! check that the compositor asks before it acts, and before it tells.

mod running;

use std::io::{BufReader, Write};
use std::os::unix::net::UnixStream;
use std::time::Duration;

use domicile_protocol::{
    ChromeMessage, HostMessage, Permission, ShellPackage, SystemErrorKind, SystemReply,
    SystemRequest, PROTOCOL_VERSION,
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
        let said = UnixStream::connect(compositor.socket()).expect("the compositor's socket");
        said.set_read_timeout(Some(AS_LONG_AS_AN_ANSWER_TAKES))
            .expect("a read that can time out");
        let mut page = Page {
            heard: BufReader::new(said.try_clone().expect("a second handle")),
            said,
        };
        page.say(&ChromeMessage::Hello {
            protocol_version: PROTOCOL_VERSION,
            checked: false,
            shell: Some(ShellPackage {
                spec: "a-shell@1.0.0".into(),
                permissions,
            }),
        });
        page
    }

    fn say(&mut self, message: &ChromeMessage) {
        say(&mut self.said, message).expect("the socket takes a message");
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
