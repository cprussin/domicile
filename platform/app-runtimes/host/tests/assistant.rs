//! Tests for asking the assistant who is signed in.

use std::os::unix::net::UnixStream;
use std::sync::{Arc, Mutex};

use domicile_app_host::assistant::{account, sign_out, AssistantAccount};
use domicile_app_host::folder_chooser::connected;

/// An assistant that says `account`, or that it is not installed, and notes
/// each sign-out.
struct Assistant {
    account: Option<&'static str>,
    signed_out: Arc<Mutex<u32>>,
}

#[derive(Debug, zbus::DBusError)]
#[zbus(prefix = "org.freedesktop.DBus.Error")]
enum Refusal {
    ServiceUnknown,
}

#[zbus::interface(name = "com.domicile_desktop.Assistant1")]
impl Assistant {
    fn account(&self) -> Result<String, Refusal> {
        self.account
            .map(str::to_string)
            .ok_or(Refusal::ServiceUnknown)
    }

    fn sign_out(&self) {
        *self.signed_out.lock().unwrap() += 1;
    }
}

/// The client's end of an [`Assistant`], and how often it signed out.
fn an_assistant(
    account: Option<&'static str>,
) -> (zbus::Connection, zbus::Connection, Arc<Mutex<u32>>) {
    let (theirs, ours) = UnixStream::pair().unwrap();
    let signed_out = Arc::default();
    let assistant = Assistant {
        account,
        signed_out: Arc::clone(&signed_out),
    };
    let server = std::thread::spawn(move || {
        zbus::block_on(
            zbus::connection::Builder::unix_stream(theirs)
                .server(zbus::Guid::generate())
                .p2p()
                .serve_at("/com/domicile_desktop/Assistant", assistant)
                .build(),
        )
        .unwrap()
    });
    let client = connected(zbus::connection::Builder::unix_stream(ours).p2p()).unwrap();
    (server.join().unwrap(), client, signed_out)
}

#[test]
fn it_says_who_is_signed_in() {
    let (_server, client, _) =
        an_assistant(Some(r#"{"kind":"signed-in","email":"you@example.com"}"#));
    assert_eq!(
        account(&client),
        Ok(Some(AssistantAccount::SignedIn {
            email: Some("you@example.com".to_string())
        }))
    );
    let (_server, client, _) = an_assistant(Some(r#"{"kind":"signed-out"}"#));
    assert_eq!(account(&client), Ok(Some(AssistantAccount::SignedOut)));
}

#[test]
fn one_that_is_not_installed_has_nobody() {
    let (_server, client, _) = an_assistant(None);
    assert_eq!(account(&client), Ok(None));
}

#[test]
fn an_answer_it_can_t_read_is_quoted() {
    let (_server, client, _) = an_assistant(Some("nobody"));
    assert!(account(&client).unwrap_err().contains("nobody"));
}

#[test]
fn it_signs_out() {
    let (_server, client, signed_out) = an_assistant(None);
    assert_eq!(sign_out(&client), Ok(()));
    assert_eq!(*signed_out.lock().unwrap(), 1);
}
