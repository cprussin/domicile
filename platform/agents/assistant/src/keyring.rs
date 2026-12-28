//! Where the sign-in is kept: the user's keyring, over the Secret Service.

use std::collections::HashMap;

use zbus::export::ordered_stream::OrderedStreamExt;
use zbus::zvariant::Type;
use zbus::{Connection, ObjectPath, OwnedObjectPath, OwnedVariant, Variant};

use serde::{Deserialize, Serialize};

use crate::Failure;

/// Keeps one text between runs.
pub trait Keyring: Send + Sync {
    fn read(&self) -> Result<Option<String>, Failure>;
    fn write(&self, text: &str) -> Result<(), Failure>;
}

const SECRETS: &str = "org.freedesktop.secrets";
const SERVICE: &str = "/org/freedesktop/secrets";
const DEFAULT: &str = "/org/freedesktop/secrets/aliases/default";

/// What the item is called in a keyring's own app.
const LABEL: &str = "Domicile assistant";

/// What finds the item again.
const ATTRIBUTES: [(&str, &str); 1] = [("application", "com.domicile_desktop.Assistant")];

/// The Secret Service on `0`'s bus, as gnome-keyring and KWallet serve it.
pub struct SecretService(pub Connection);

/// A secret as the Secret Service passes it: the session, its parameters, the
/// secret and its type.
#[derive(Serialize, Deserialize, Type)]
struct Secret(OwnedObjectPath, Vec<u8>, Vec<u8>, String);

impl Keyring for SecretService {
    fn read(&self) -> Result<Option<String>, Failure> {
        let Some(item) = self.item()? else {
            return Ok(None);
        };
        let session = self.session()?;
        let secret: Secret = self.call(&item, "Item", "GetSecret", &(session,))?;
        String::from_utf8(secret.2)
            .map(Some)
            .map_err(|why| Failure::Keyring(why.to_string()))
    }

    fn write(&self, text: &str) -> Result<(), Failure> {
        self.has_default()?;
        self.unlocked(&[path(DEFAULT)])?;
        let secret = Secret(
            self.session()?,
            Vec::new(),
            text.as_bytes().to_vec(),
            "text/plain".into(),
        );
        let properties = HashMap::from([
            ("org.freedesktop.Secret.Item.Label", Variant::from(LABEL)),
            (
                "org.freedesktop.Secret.Item.Attributes",
                Variant::from(HashMap::from(ATTRIBUTES)),
            ),
        ]);
        let (_, prompt): (OwnedObjectPath, OwnedObjectPath) = self.call(
            &path(DEFAULT),
            "Collection",
            "CreateItem",
            &(properties, secret, true),
        )?;
        self.prompted(&prompt)
    }
}

impl SecretService {
    /// Makes the default keyring where there is none, as for a user who logs in
    /// without a password. The user picks its password.
    fn has_default(&self) -> Result<(), Failure> {
        let default: OwnedObjectPath =
            self.call(&path(SERVICE), "Service", "ReadAlias", &("default",))?;
        if default.as_str() != "/" {
            return Ok(());
        }
        let properties = HashMap::from([(
            "org.freedesktop.Secret.Collection.Label",
            Variant::from("Default"),
        )]);
        let (_, prompt): (OwnedObjectPath, OwnedObjectPath) = self.call(
            &path(SERVICE),
            "Service",
            "CreateCollection",
            &(properties, "default"),
        )?;
        self.prompted(&prompt)
    }

    /// The item, unlocked, if it was ever written.
    fn item(&self) -> Result<Option<OwnedObjectPath>, Failure> {
        let (unlocked, locked): (Vec<OwnedObjectPath>, Vec<OwnedObjectPath>) = self.call(
            &path(SERVICE),
            "Service",
            "SearchItems",
            &(HashMap::from(ATTRIBUTES),),
        )?;
        match unlocked.into_iter().next() {
            Some(item) => Ok(Some(item)),
            None => {
                self.unlocked(&locked)?;
                Ok(locked.into_iter().next())
            }
        }
    }

    /// Unlocks `objects`, asking the user where the keyring must.
    fn unlocked(&self, objects: &[OwnedObjectPath]) -> Result<(), Failure> {
        if objects.is_empty() {
            return Ok(());
        }
        let (_, prompt): (Vec<OwnedObjectPath>, OwnedObjectPath) =
            self.call(&path(SERVICE), "Service", "Unlock", &(objects,))?;
        self.prompted(&prompt)
    }

    /// Shows the keyring's `prompt`, if there is one, until the user answers
    /// it.
    fn prompted(&self, prompt: &OwnedObjectPath) -> Result<(), Failure> {
        if prompt.as_str() == "/" {
            return Ok(());
        }
        let proxy = zbus::block_on(zbus::Proxy::new(
            &self.0,
            SECRETS,
            prompt.clone(),
            "org.freedesktop.Secret.Prompt",
        ))
        .map_err(refused)?;
        let mut completed = zbus::block_on(proxy.receive_signal("Completed")).map_err(refused)?;
        self.call::<()>(prompt, "Prompt", "Prompt", &("",))?;
        let answer = zbus::block_on(completed.next())
            .ok_or_else(|| Failure::Keyring("it went away".into()))?;
        let (dismissed, _): (bool, OwnedVariant) = answer.body().deserialize().map_err(refused)?;
        match dismissed {
            false => Ok(()),
            true => Err(Failure::Keyring("it is locked".into())),
        }
    }

    /// A session to pass secrets in. Plain: they cross the user's own session
    /// bus alone, as libsecret's do.
    fn session(&self) -> Result<OwnedObjectPath, Failure> {
        let (_, session): (OwnedVariant, OwnedObjectPath) = self.call(
            &path(SERVICE),
            "Service",
            "OpenSession",
            &("plain", Variant::from("")),
        )?;
        Ok(session)
    }

    fn call<R>(
        &self,
        path: &OwnedObjectPath,
        interface: &str,
        method: &str,
        body: &(impl Serialize + Type),
    ) -> Result<R, Failure>
    where
        R: for<'d> Deserialize<'d> + Type,
    {
        zbus::block_on(self.0.call_method(
            Some(SECRETS),
            path,
            Some(format!("org.freedesktop.Secret.{interface}").as_str()),
            method,
            body,
        ))
        .and_then(|answer| answer.body().deserialize())
        .map_err(refused)
    }
}

fn path(path: &'static str) -> OwnedObjectPath {
    ObjectPath::from_static_str_unchecked(path).into()
}

fn refused(why: impl std::fmt::Display) -> Failure {
    Failure::Keyring(why.to_string())
}
