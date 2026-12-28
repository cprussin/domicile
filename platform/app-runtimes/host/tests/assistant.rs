//! Tests for asking the assistant who is signed in, and giving it API keys.

use std::os::unix::net::UnixStream;
use std::sync::{Arc, Mutex};

use domicile_app_host::assistant::{
    account, keys, set_key, sign_out, AssistantAccount, AssistantProvider,
};
use domicile_app_host::folder_chooser::connected;

/// An assistant that says `account`, or that it is not installed, and notes
/// each sign-out and each key.
struct Assistant {
    account: Option<&'static str>,
    noted: Arc<Mutex<Noted>>,
}

#[derive(Default)]
struct Noted {
    signed_out: u32,
    keys: Vec<(String, String)>,
}

#[derive(Debug, zbus::DBusError)]
#[zbus(prefix = "org.freedesktop.DBus.Error")]
enum Refusal {
    ServiceUnknown,
}

#[derive(Debug, zbus::DBusError)]
#[zbus(prefix = "com.domicile_desktop.Assistant1.Error")]
enum KeyRefusal {
    Keyring(String),
}

#[zbus::interface(name = "com.domicile_desktop.Assistant1")]
impl Assistant {
    fn account(&self) -> Result<String, Refusal> {
        self.account
            .map(str::to_string)
            .ok_or(Refusal::ServiceUnknown)
    }

    fn sign_out(&self) {
        self.noted.lock().unwrap().signed_out += 1;
    }

    fn keys(&self) -> String {
        r#"["openai","openrouter"]"#.to_string()
    }

    fn set_key(&self, provider: String, key: String) -> Result<(), KeyRefusal> {
        if key == "refused" {
            return Err(KeyRefusal::Keyring("it is locked".to_string()));
        }
        self.noted.lock().unwrap().keys.push((provider, key));
        Ok(())
    }
}

/// The client's end of an [`Assistant`], and what it noted.
fn an_assistant(
    account: Option<&'static str>,
) -> (zbus::Connection, zbus::Connection, Arc<Mutex<Noted>>) {
    let (theirs, ours) = UnixStream::pair().unwrap();
    let noted = Arc::default();
    let assistant = Assistant {
        account,
        noted: Arc::clone(&noted),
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
    (server.join().unwrap(), client, noted)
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
    let (_server, client, noted) = an_assistant(None);
    assert_eq!(sign_out(&client), Ok(()));
    assert_eq!(noted.lock().unwrap().signed_out, 1);
}

#[test]
fn it_says_whose_keys_it_has_and_takes_one() {
    let (_server, client, noted) = an_assistant(None);
    assert_eq!(
        keys(&client),
        Ok(vec![
            AssistantProvider::Openai,
            AssistantProvider::Openrouter
        ])
    );
    let claude = AssistantProvider::Claude;
    assert_eq!(set_key(&client, claude, Some("a key")), Ok(()));
    assert_eq!(set_key(&client, claude, None), Ok(()));
    let kept = |key: &str| ("claude".to_string(), key.to_string());
    assert_eq!(noted.lock().unwrap().keys, [kept("a key"), kept("")]);
    assert_eq!(
        set_key(&client, claude, Some("refused")).unwrap_err(),
        "Your keyring can't be used. Unlock it, then try again."
    );
}
