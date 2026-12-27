//! The service and the keyring, on a session bus of the tests' own.

#[expect(dead_code, reason = "shared with the other tests")]
mod stand_ins;

use std::collections::HashMap;
use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};

use zbus::export::ordered_stream::OrderedStreamExt;
use zbus::{Connection, OwnedObjectPath, OwnedVariant, Variant};

use domicile_assistant::account::Accounts;
use domicile_assistant::http::Endpoints;
use domicile_assistant::keyring::{Keyring, SecretService};
use domicile_assistant::provider::Provider;
use domicile_assistant::service::{self, Assistant};
use domicile_assistant::talk::{End, Talk};
use domicile_assistant::Failure;

use stand_ins::{no_phone, says, until, OpenAi, Pocket, Tools};

/// The name that makes a process the desktop.
const DESKTOP: &str = "org.freedesktop.impl.portal.desktop.domicile";

/// A private `dbus-daemon`, stopped on drop.
struct Bus {
    daemon: Child,
    address: String,
    _directory: tempfile::TempDir,
}

impl Bus {
    fn started() -> Bus {
        let directory = tempfile::tempdir().unwrap();
        let config = directory.path().join("bus.conf");
        std::fs::write(
            &config,
            format!(
                r#"<busconfig>
  <type>session</type>
  <listen>unix:path={}</listen>
  <policy context="default">
    <allow send_destination="*" eavesdrop="true"/>
    <allow eavesdrop="true"/>
    <allow own="*"/>
  </policy>
</busconfig>"#,
                directory.path().join("bus").display()
            ),
        )
        .unwrap();
        let mut daemon = Command::new("dbus-daemon")
            .arg("--nofork")
            .arg("--print-address")
            .arg(format!("--config-file={}", config.display()))
            .stdout(Stdio::piped())
            .spawn()
            .expect("dbus-daemon starts; it is in `nix develop .#full`");
        let mut address = String::new();
        BufReader::new(daemon.stdout.take().unwrap())
            .read_line(&mut address)
            .unwrap();
        Bus {
            daemon,
            address: address.trim().to_string(),
            _directory: directory,
        }
    }

    fn client(&self) -> Connection {
        zbus::block_on(zbus::connection::Builder::address(self.address.as_str()).build()).unwrap()
    }
}

impl Drop for Bus {
    fn drop(&mut self) {
        let _ = self.daemon.kill();
        let _ = self.daemon.wait();
    }
}

fn call(
    client: &Connection,
    member: &str,
    body: &(impl serde::Serialize + zbus::zvariant::Type),
) -> zbus::Result<zbus::Message> {
    zbus::block_on(client.call_method(
        Some(service::NAME),
        service::PATH,
        Some("com.domicile_desktop.Assistant1"),
        member,
        body,
    ))
}

#[test]
#[ignore = "a helper the test below runs as a process of its own"]
fn another_process_is_the_desktop() {
    let bus = zbus::block_on(Connection::session()).unwrap();
    zbus::block_on(bus.request_name(DESKTOP)).unwrap();
    loop {
        std::thread::park();
    }
}

#[test]
fn the_desktop_alone_may_ask_it() {
    let bus = Bus::started();
    let openai = OpenAi::started();
    let serving = bus.client();
    let talk = Talk::new(
        Accounts::new(Pocket::signed_in(3600), openai.endpoints.clone()),
        Box::new(|_| {
            let end: End = Box::new(|| {});
            Ok((end, Tools::default()))
        }),
        no_phone(),
        Box::new({
            let serving = serving.clone();
            move || service::changed(&serving)
        }),
    );
    zbus::block_on(serving.object_server().at(service::PATH, Assistant(talk))).unwrap();
    zbus::block_on(serving.request_name(service::NAME)).unwrap();

    // Nobody is the desktop yet, and then another process is.
    let shell = bus.client();
    let ask = (r#"{"text": "Hello", "programs": true}"#,);
    assert!(call(&shell, "State", &()).is_err());
    let mut other = Command::new(std::env::current_exe().unwrap())
        .args(["--ignored", "--exact", "another_process_is_the_desktop"])
        .env("DBUS_SESSION_BUS_ADDRESS", &bus.address)
        .stdout(Stdio::null())
        .spawn()
        .unwrap();
    let names = zbus::block_on(zbus::fdo::DBusProxy::new(&shell)).unwrap();
    until("another desktop", || {
        zbus::block_on(names.name_has_owner(DESKTOP.try_into().unwrap()))
            .unwrap()
            .then_some(())
    });
    for refused in [call(&shell, "State", &()), call(&shell, "Ask", &ask)] {
        assert!(refused
            .unwrap_err()
            .to_string()
            .contains("only the desktop"));
    }
    // Settings is another program, and may see and end the sign-in.
    until("the keyring says who it is", || {
        let account: String = call(&shell, "Account", &())
            .unwrap()
            .body()
            .deserialize()
            .unwrap();
        account.contains("signed-in").then_some(())
    });
    other.kill().unwrap();
    other.wait().unwrap();
    until("this process is the desktop", || {
        zbus::block_on(shell.request_name(DESKTOP)).ok()
    });

    let proxy = zbus::block_on(zbus::Proxy::new(
        &shell,
        service::NAME,
        service::PATH,
        "com.domicile_desktop.Assistant1",
    ))
    .unwrap();
    let mut changes = zbus::block_on(proxy.receive_signal("Changed")).unwrap();
    openai.thinks(&[says("Hello, you.")]);
    call(&shell, "Ask", &ask).unwrap();
    assert!(call(&shell, "Ask", &("{}",)).is_err());
    loop {
        // Any program hears the signal, so it says nothing.
        let change = zbus::block_on(changes.next()).unwrap();
        assert_eq!(change.body().signature().to_string(), "");
        let state: String = call(&shell, "State", &())
            .unwrap()
            .body()
            .deserialize()
            .unwrap();
        let state: serde_json::Value = serde_json::from_str(&state).unwrap();
        if state["phase"] == "idle" && state["entries"][1]["text"] == "Hello, you." {
            assert_eq!(state["account"]["kind"], "signed-in");
            assert_eq!(state["entries"][0]["kind"], "you");
            break;
        }
    }
    let anyone = bus.client();
    call(&anyone, "SignOut", &()).unwrap();
    let account: String = call(&anyone, "Account", &())
        .unwrap()
        .body()
        .deserialize()
        .unwrap();
    assert_eq!(account, r#"{"kind":"signed-out"}"#);

    let keys = || -> String {
        call(&anyone, "Keys", &())
            .unwrap()
            .body()
            .deserialize()
            .unwrap()
    };
    call(&anyone, "SetKey", &("claude", " sk-ant\n")).unwrap();
    assert_eq!(keys(), r#"["claude"]"#);
    call(&anyone, "SetKey", &("claude", "")).unwrap();
    assert_eq!(keys(), "[]");
    assert!(call(&anyone, "SetKey", &("another", "k")).is_err());
}

/// A Secret Service that starts locked, unlocked through a prompt the user
/// answers with `unlocks`.
#[derive(Clone)]
struct Secrets {
    unlocks: bool,
    /// Whether there is a default keyring.
    made: Arc<Mutex<bool>>,
    kept: Arc<Mutex<Option<Vec<u8>>>>,
    locked: Arc<Mutex<bool>>,
}

const COLLECTION: &str = "/org/freedesktop/secrets/collection/login";
const ITEM: &str = "/org/freedesktop/secrets/collection/login/1";
const PROMPT: &str = "/org/freedesktop/secrets/prompt/1";

fn path(path: &str) -> OwnedObjectPath {
    path.try_into().unwrap()
}

type Secret = (OwnedObjectPath, Vec<u8>, Vec<u8>, String);

#[zbus::interface(name = "org.freedesktop.Secret.Service")]
impl Secrets {
    fn open_session(
        &self,
        algorithm: String,
        _input: OwnedVariant,
    ) -> (OwnedVariant, OwnedObjectPath) {
        assert_eq!(algorithm, "plain");
        let none = Variant::from("").try_to_owned().unwrap();
        (none, path("/org/freedesktop/secrets/session/1"))
    }

    fn search_items(
        &self,
        attributes: HashMap<String, String>,
    ) -> (Vec<OwnedObjectPath>, Vec<OwnedObjectPath>) {
        assert_eq!(attributes["application"], "com.domicile_desktop.Assistant");
        let found = match self.kept.lock().unwrap().is_some() {
            true => vec![path(ITEM)],
            false => Vec::new(),
        };
        match *self.locked.lock().unwrap() {
            true => (Vec::new(), found),
            false => (found, Vec::new()),
        }
    }

    fn read_alias(&self, name: String) -> OwnedObjectPath {
        assert_eq!(name, "default");
        path(match *self.made.lock().unwrap() {
            true => COLLECTION,
            false => "/",
        })
    }

    fn create_collection(
        &self,
        properties: HashMap<String, OwnedVariant>,
        alias: String,
    ) -> (OwnedObjectPath, OwnedObjectPath) {
        assert!(properties.contains_key("org.freedesktop.Secret.Collection.Label"));
        assert_eq!(alias, "default");
        *self.made.lock().unwrap() = true;
        (path("/"), path(PROMPT))
    }

    fn unlock(&self, objects: Vec<OwnedObjectPath>) -> (Vec<OwnedObjectPath>, OwnedObjectPath) {
        match *self.locked.lock().unwrap() {
            true => (Vec::new(), path(PROMPT)),
            false => (objects, path("/")),
        }
    }
}

struct Prompt(Secrets);

#[zbus::interface(name = "org.freedesktop.Secret.Prompt")]
impl Prompt {
    async fn prompt(&self, #[zbus(connection)] bus: &Connection, _window: String) {
        if self.0.unlocks {
            *self.0.locked.lock().unwrap() = false;
        }
        bus.emit_signal(
            None::<()>,
            PROMPT,
            "org.freedesktop.Secret.Prompt",
            "Completed",
            &(!self.0.unlocks, Variant::from("")),
        )
        .await
        .unwrap();
    }
}

struct Collection(Secrets);

#[zbus::interface(name = "org.freedesktop.Secret.Collection")]
impl Collection {
    fn create_item(
        &self,
        properties: HashMap<String, OwnedVariant>,
        secret: Secret,
        replace: bool,
    ) -> (OwnedObjectPath, OwnedObjectPath) {
        assert!(*self.0.made.lock().unwrap(), "there is no default keyring");
        assert!(!*self.0.locked.lock().unwrap(), "it was not unlocked");
        assert!(replace && properties.contains_key("org.freedesktop.Secret.Item.Attributes"));
        *self.0.kept.lock().unwrap() = Some(secret.2);
        (path(ITEM), path("/"))
    }
}

struct Item(Secrets);

#[zbus::interface(name = "org.freedesktop.Secret.Item")]
impl Item {
    fn get_secret(
        &self,
        session: OwnedObjectPath,
    ) -> ((OwnedObjectPath, Vec<u8>, Vec<u8>, String),) {
        let kept = self.0.kept.lock().unwrap().clone().unwrap();
        ((session, Vec::new(), kept, "text/plain".into()),)
    }
}

/// A keyring on `bus`, served by `secrets`.
fn keyring(bus: &Bus, secrets: &Secrets) -> SecretService {
    let serving = bus.client();
    let server = serving.object_server();
    zbus::block_on(async {
        let root = "/org/freedesktop/secrets";
        server.at(root, secrets.clone()).await.unwrap();
        let default = "/org/freedesktop/secrets/aliases/default";
        server
            .at(default, Collection(secrets.clone()))
            .await
            .unwrap();
        server.at(ITEM, Item(secrets.clone())).await.unwrap();
        server.at(PROMPT, Prompt(secrets.clone())).await.unwrap();
        serving
            .request_name("org.freedesktop.secrets")
            .await
            .unwrap();
    });
    // It serves for as long as the test's bus runs.
    std::mem::forget(serving);
    SecretService(bus.client())
}

#[test]
fn the_keyring_keeps_the_sign_in_asking_the_user_to_unlock_it() {
    let bus = Bus::started();
    let secrets = Secrets {
        unlocks: true,
        made: Arc::new(Mutex::new(true)),
        kept: Arc::default(),
        locked: Arc::new(Mutex::new(true)),
    };
    let keyring = keyring(&bus, &secrets);
    assert_eq!(keyring.read(), Ok(None));
    keyring.write("one").unwrap();
    keyring.write("two").unwrap();
    *secrets.locked.lock().unwrap() = true;
    assert_eq!(keyring.read(), Ok(Some("two".into())));
}

#[test]
fn a_computer_with_no_keyring_gets_one() {
    let bus = Bus::started();
    let secrets = Secrets {
        unlocks: true,
        made: Arc::default(),
        kept: Arc::default(),
        locked: Arc::default(),
    };
    let keyring = keyring(&bus, &secrets);
    assert_eq!(keyring.read(), Ok(None));
    keyring.write("one").unwrap();
    assert!(*secrets.made.lock().unwrap());
    assert_eq!(keyring.read(), Ok(Some("one".into())));
}

#[test]
fn a_keyring_the_user_leaves_locked_is_an_error() {
    let bus = Bus::started();
    let secrets = Secrets {
        unlocks: false,
        made: Arc::new(Mutex::new(true)),
        kept: Arc::new(Mutex::new(Some(b"one".to_vec()))),
        locked: Arc::new(Mutex::new(true)),
    };
    let keyring = keyring(&bus, &secrets);
    let locked = Err(Failure::Keyring("it is locked".into()));
    assert_eq!(keyring.read(), locked);
    assert_eq!(keyring.write("two"), locked.map(|_: Option<String>| ()));
}

#[test]
fn a_key_the_keyring_refuses_is_not_kept() {
    let bus = Bus::started();
    let secrets = Secrets {
        unlocks: false,
        made: Arc::new(Mutex::new(true)),
        kept: Arc::default(),
        locked: Arc::new(Mutex::new(true)),
    };
    let accounts = Accounts::new(keyring(&bus, &secrets), Endpoints::real());
    assert!(accounts.set_key(Provider::Claude, Some("a key")).is_err());
    assert_eq!(accounts.keys(), Ok(Vec::new()));
}
