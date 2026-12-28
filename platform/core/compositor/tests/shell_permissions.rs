//! A shell is held to the permissions its package lists.
//!
//! `domicile_host::permissions`' tests cover which message needs which. These
//! check that the compositor asks before it acts, and before it tells.

mod running;

use std::collections::HashMap;
use std::io::{BufReader, Write};
use std::os::unix::net::UnixStream;
use std::sync::mpsc::{channel, Receiver};
use std::time::Duration;

use domicile_protocol::{
    ChromeMessage, FileChooserAnswer, HostMessage, ListedSite, Passphrase, Permission,
    PortalAnswer, Settled, ShellAnswer, ShellPackage, ShellPermissionChange, ShellQuestion, Site,
    SystemErrorKind, SystemReply, SystemRequest, PROTOCOL_VERSION,
};
use test_chrome::{hear, say};

use crate::running::bus::Bus;
use crate::running::{Compositor, THE_PASSPHRASE};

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
                sites: Vec::new(),
                publisher: None,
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
        sites: Vec::new(),
        publisher: None,
        reasons: [(Permission::Files, "For your notes".into())].into(),
    }
}

fn wants(permission: Permission) -> ChromeMessage {
    ChromeMessage::SystemRequest {
        id: 2,
        request: SystemRequest::AskPermission {
            permission,
            site: None,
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
        HostMessage::ShellPermissions { allowed, .. } => {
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
            allowed: Some(vec![Permission::ClipboardHistory]),
            sites: vec![],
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
        site: None,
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

fn settled(message: &HostMessage) -> Option<Settled> {
    match message {
        HostMessage::ShellSettled { answer } => Some(*answer),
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
    assert_eq!(launcher.hears(settled), Settled::Agreed);
    let (_, reply) = Page::running_a(&compositor, harbor()).asked(SystemRequest::Permissions);
    assert_eq!(
        reply,
        SystemReply::Permissions {
            allowed: Some(vec![Permission::Files]),
            sites: vec![],
        }
    );

    // The next time, nobody is asked.
    let mut launcher = Page::connected(&compositor);
    launcher.say(&to_run(harbor()));
    assert_eq!(launcher.hears(settled), Settled::Agreed);
}

#[test]
fn the_launcher_hears_whether_to_leave_a_shell_that_was_taken_down() {
    let compositor = Compositor::started_with(A_DESK);
    let mut desk = Page::running(&compositor, None);
    let mut launcher = Page::connected(&compositor);
    launcher.say(&ChromeMessage::AskToLeaveShell {
        shell: harbor(),
        why: "It copied.".into(),
    });
    let question = desk.hears(question);
    assert_eq!(question.taken_down.as_deref(), Some("It copied."));
    desk.say(&ChromeMessage::AnswerAboutShell {
        id: question.id,
        answer: ShellAnswer::Agreed { allowed: vec![] },
    });
    assert_eq!(launcher.hears(settled), Settled::Agreed);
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
            allowed: Some(vec![Permission::Files]),
            sites: vec![],
        }
    );
}

/// A permission for one site is asked for and held for that site alone.
#[test]
fn a_shell_uses_the_one_site_the_user_lets_it() {
    let compositor = Compositor::started_with(A_DESK);
    let site = |text: &str| Site::try_from(text.to_string()).expect("a site");
    let gmail = ListedSite {
        site: site("https://mail.example.com"),
        reason: None,
    };
    let mut page = Page::running_a(
        &compositor,
        ShellPackage {
            sites: vec![ListedSite {
                reason: Some("For the unread count".into()),
                ..gmail.clone()
            }],
            ..harbor()
        },
    );
    let reads = |site: Site| SystemRequest::AskPermission {
        permission: Permission::SignedInPages,
        site: Some(site.to_string()),
        reason: None,
    };

    let (_, reply) = page.asked(reads(site("https://bank.example")));
    let SystemReply::Failed { error } = reply else {
        panic!("the user was asked: {reply:?}");
    };
    assert_eq!(error.kind, SystemErrorKind::PermissionDenied);
    assert!(
        error.message.contains("domicile.sites"),
        "{}",
        error.message
    );

    page.say(&ChromeMessage::SystemRequest {
        id: 2,
        request: reads(gmail.site.clone()),
    });
    let asked = page.hears(question);
    let name = "signed-in-pages https://mail.example.com";
    assert_eq!(asked.permissions[0].permission, name);
    page.say(&ChromeMessage::AnswerAboutShell {
        id: asked.id,
        answer: ShellAnswer::Agreed {
            allowed: vec![name.into()],
        },
    });
    let told = page.hears(|message| match message {
        HostMessage::ShellPermissions { sites, .. } if !sites.is_empty() => Some(sites.clone()),
        _ => None,
    });
    assert_eq!(told, [gmail]);
}

/// `ask` takes any address, as `allows` does, and one for every website covers
/// those a package can't name.
#[test]
fn a_shell_asks_for_an_address_no_package_can_name() {
    let compositor = Compositor::started_with(A_DESK);
    let on_the_network = || SystemRequest::AskPermission {
        permission: Permission::SignedInPages,
        site: Some("http://nas.local".into()),
        reason: None,
    };

    let mut everywhere = Page::running(&compositor, Some(vec![Permission::SignedInPages]));
    let (_, reply) = everywhere.asked(on_the_network());
    assert_eq!(reply, SystemReply::Permitted { allowed: true });

    let mut nowhere = Page::running_a(&compositor, harbor());
    let (_, reply) = nowhere.asked(on_the_network());
    let SystemReply::Failed { error } = reply else {
        panic!("the user was asked: {reply:?}");
    };
    assert_eq!(error.kind, SystemErrorKind::PermissionDenied);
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
        site: None,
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
        change: ShellPermissionChange::Switch {
            shell: harbor().spec,
            permission: Permission::Files,
            site: None,
            allowed: false,
        },
    });
    let refused = settings.hears(|message| match message {
        HostMessage::ShellPermissionSet { refused } => Some(refused.clone()),
        _ => None,
    });
    assert_eq!(refused, None);
    page.hears(|message| match message {
        HostMessage::ShellPermissions { allowed, .. } => {
            allowed.as_ref().filter(|a| a.is_empty()).map(|_| ())
        }
        _ => None,
    });
    let (_, reply) = page.asked(the_home());
    assert!(matches!(reply, SystemReply::Failed { .. }), "{reply:?}");
}

fn requests(message: &HostMessage) -> Option<usize> {
    match message {
        HostMessage::PortalRequests { items, .. } => Some(items.len()),
        _ => None,
    }
}

/// An application on `bus` asks which app opens a file. Says once it hears.
fn asks_which_app(bus: &Bus) -> Receiver<()> {
    let backend = "org.freedesktop.impl.portal.desktop.domicile";
    let app = bus.client_once(backend);
    let (answered, answer) = channel();
    std::thread::spawn(move || {
        let request = "/org/freedesktop/portal/desktop/request/1_9/a";
        zbus::block_on(app.call_method(
            Some(backend),
            "/org/freedesktop/portal/desktop",
            Some("org.freedesktop.impl.portal.AppChooser"),
            "ChooseApplication",
            &(
                zbus::ObjectPath::try_from(request).expect("a path"),
                "org.example.Files",
                "",
                vec!["org.example.Editor"],
                HashMap::<String, zbus::OwnedVariant>::new(),
            ),
        ))
        .map(|_| answered.send(()))
    });
    answer
}

/// Nothing is answered while the desk is locked, so the refusal waits for it.
#[test]
fn an_app_no_shell_may_answer_is_refused_once_the_desk_opens() {
    let bus = Bus::started();
    let compositor = Compositor::started_on_a_bus(A_DESK, &bus.address);
    let mut page = Page::running(&compositor, None);
    // An application asking before the shell has joined is refused at once.
    page.asked(the_home());
    let answer = asks_which_app(&bus);
    page.hears(|message| requests(message).filter(|&count| count == 1));
    page.say(&ChromeMessage::Lock);
    let locked = |wanted| {
        move |message: &HostMessage| match message {
            HostMessage::Locked { locked } if *locked == wanted => Some(()),
            _ => None,
        }
    };
    page.hears(locked(true));
    drop(page);
    let mut page = Page::running(&compositor, Some(vec![]));
    page.hears(locked(true));
    compositor.wait_for_log("this desktop is locked");

    page.say(&ChromeMessage::Unlock {
        passphrase: Passphrase::from(THE_PASSPHRASE),
    });
    page.hears(locked(false));

    answer
        .recv_timeout(AS_LONG_AS_AN_ANSWER_TAKES)
        .expect("the application is answered");
}

/// What it showed of a part goes with the part. Nothing else would ever take
/// it off the screen: it hears no more of it.
#[test]
fn a_shell_drops_what_it_heard_of_a_part_the_user_takes_back() {
    let compositor = Compositor::started_with(A_DESK);
    let shell = ShellPackage {
        permissions: Some(vec![
            Permission::AppRequests,
            Permission::ClipboardHistory,
            Permission::NotificationCenter,
        ]),
        ..harbor()
    };
    let mut page = Page::running_a(&compositor, shell.clone());
    // Settings changes only a shell the user has answered about.
    page.say(&wants(Permission::ClipboardHistory));
    let id = page.hears(question).id;
    page.say(&ChromeMessage::AnswerAboutShell {
        id,
        answer: ShellAnswer::Declined,
    });
    assert!(!page.hears(permitted));
    let mut settings = Page::connected(&compositor);
    let mut switch = |permission, allowed| {
        settings.say(&ChromeMessage::SetShellPermission {
            change: ShellPermissionChange::Switch {
                shell: shell.spec.clone(),
                permission,
                site: None,
                allowed,
            },
        });
        settings.hears(|message| {
            matches!(message, HostMessage::ShellPermissionSet { .. }).then_some(())
        });
    };
    for permission in shell.permissions.clone().expect("a list") {
        switch(permission, true);
        // The shell may have had it pressed, so the user is asked.
        let id = page.hears(question).id;
        page.say(&ChromeMessage::AnswerAboutShell {
            id,
            answer: ShellAnswer::Agreed {
                allowed: vec![permission.to_string()],
            },
        });
        page.hears(|message| match message {
            HostMessage::ShellPermissions { allowed, .. } => {
                allowed.as_ref()?.contains(&permission).then_some(())
            }
            _ => None,
        });
        switch(permission, false);
        page.hears(|message| match message {
            HostMessage::ShellPermissions { allowed, .. } => {
                allowed.as_ref()?.is_empty().then_some(())
            }
            _ => None,
        });
        page.hears(|message| {
            let emptied = match message {
                HostMessage::PortalRequests { items, .. } => {
                    permission == Permission::AppRequests && items.is_empty()
                }
                HostMessage::Clipboard { entries } => {
                    permission == Permission::ClipboardHistory && entries.is_empty()
                }
                HostMessage::Notifications { items } => {
                    permission == Permission::NotificationCenter && items.is_empty()
                }
                _ => false,
            };
            emptied.then_some(())
        });
    }
}

/// A folder to pick, holding `boat.jpg`.
fn a_folder() -> (tempfile::TempDir, String) {
    let folder = tempfile::tempdir().expect("a folder");
    std::fs::write(folder.path().join("boat.jpg"), "a boat").expect("written");
    let real = folder.path().canonicalize().expect("it is there");
    let real = real.to_str().expect("UTF-8").to_string();
    (folder, real)
}

/// The id of the folder question on the screen, and who asks.
fn folder_question(message: &HostMessage) -> Option<(u32, String)> {
    match message {
        HostMessage::AskForApp {
            asker,
            for_a_shell: true,
            request: Some(request),
            ..
        } => Some((request.id, asker.clone())),
        _ => None,
    }
}

fn given(message: &HostMessage) -> Option<Option<String>> {
    match message {
        HostMessage::SystemReply {
            reply: SystemReply::Folder { path },
            ..
        } => Some(path.clone()),
        _ => None,
    }
}

fn picks(id: u32, folder: &str) -> ChromeMessage {
    ChromeMessage::AnswerForApp {
        id,
        answer: PortalAnswer::FileChooser(FileChooserAnswer {
            paths: vec![folder.into()],
            choices: Default::default(),
            current_filter: None,
        }),
    }
}

#[test]
fn a_shell_reads_a_folder_the_user_picks_until_they_take_it_back() {
    let compositor = Compositor::started_with(A_DESK);
    let mut page = Page::running_a(&compositor, harbor());
    let (_folder, folder) = a_folder();
    let boat = SystemRequest::ReadFile {
        path: format!("{folder}/boat.jpg"),
        offset: 0,
        length: None,
    };
    let (_, reply) = page.asked(boat.clone());
    assert!(matches!(reply, SystemReply::Failed { .. }), "{reply:?}");

    page.say(&ChromeMessage::SystemRequest {
        id: 7,
        request: SystemRequest::AskFolder {
            reason: Some("Pictures for your desktop".into()),
        },
    });
    let (id, asker) = page.hears(folder_question);
    assert_eq!(asker, "Harbor");
    page.say(&picks(id, &folder));
    assert_eq!(page.hears(given), Some(folder.clone()));

    let (_, reply) = page.asked(boat.clone());
    assert!(matches!(reply, SystemReply::Read { .. }), "{reply:?}");
    let (_, reply) = page.asked(SystemRequest::WriteFile {
        path: format!("{folder}/new.jpg"),
        data: String::new(),
        atomic: false,
    });
    assert!(matches!(reply, SystemReply::Failed { .. }), "{reply:?}");
    let (_, reply) = page.asked(the_home());
    assert!(matches!(reply, SystemReply::Failed { .. }), "{reply:?}");
    let (_, reply) = page.asked(SystemRequest::Folders);
    assert_eq!(
        reply,
        SystemReply::Folders {
            paths: vec![folder.clone()]
        }
    );

    let mut settings = Page::connected(&compositor);
    settings.say(&ChromeMessage::SetShellPermission {
        change: ShellPermissionChange::TakeFolder {
            shell: harbor().spec,
            folder,
        },
    });
    let refused = settings.hears(|message| match message {
        HostMessage::ShellPermissionSet { refused } => Some(refused.clone()),
        _ => None,
    });
    assert_eq!(refused, None);
    let (_, reply) = page.asked(boat);
    assert!(matches!(reply, SystemReply::Failed { .. }), "{reply:?}");
}

#[test]
fn no_folder_is_asked_for_while_the_desk_is_locked() {
    let compositor = Compositor::started_with(A_DESK);
    let mut page = Page::running_a(&compositor, harbor());
    page.say(&ChromeMessage::Lock);
    page.hears(|message| matches!(message, HostMessage::Locked { locked: true }).then_some(()));
    let (_, reply) = page.asked(SystemRequest::AskFolder { reason: None });
    let SystemReply::Failed { error } = reply else {
        panic!("the user was asked: {reply:?}");
    };
    assert_eq!(error.kind, SystemErrorKind::Locked);
}

/// What a shell started is as good as the permission it took: a program's
/// `stdin` runs anything, however long ago it started.
#[test]
fn a_permission_switched_off_ends_what_it_started() {
    let compositor = Compositor::started_with(A_DESK);
    let (_folder, folder) = a_folder();
    let mut page = Page::running_a(
        &compositor,
        ShellPackage {
            permissions: Some(vec![Permission::Files, Permission::Programs]),
            ..harbor()
        },
    );
    let mut agrees_to = |permission: Permission, request| {
        page.say(&wants(permission));
        let id = page.hears(question).id;
        page.say(&ChromeMessage::AnswerAboutShell {
            id,
            answer: ShellAnswer::Agreed {
                allowed: vec![permission.to_string()],
            },
        });
        assert!(page.hears(permitted));
        page.say(&request);
        let reply = page.hears(|message| match message {
            HostMessage::SystemReply { reply, .. } => Some(reply.clone()),
            _ => None,
        });
        assert_eq!(reply, SystemReply::Started);
    };
    agrees_to(
        Permission::Files,
        ChromeMessage::SystemRequest {
            id: 11,
            request: SystemRequest::Watch { path: folder },
        },
    );
    agrees_to(
        Permission::Programs,
        ChromeMessage::SystemRequest {
            id: 12,
            request: SystemRequest::Spawn {
                argv: vec!["sh".into()],
                cwd: None,
                env: Default::default(),
                stdin: true,
            },
        },
    );

    let mut settings = Page::connected(&compositor);
    let mut switches_off = |permission| {
        settings.say(&ChromeMessage::SetShellPermission {
            change: ShellPermissionChange::Switch {
                shell: harbor().spec,
                permission,
                site: None,
                allowed: false,
            },
        });
        page.hears(|message| match message {
            HostMessage::SystemEnd { id, .. } => Some(*id),
            _ => None,
        })
    };
    assert_eq!(switches_off(Permission::Programs), 12);
    assert_eq!(switches_off(Permission::Files), 11);
}
