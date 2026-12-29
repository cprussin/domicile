//! The assistant's ChatGPT sign-in and API keys, as `domicile-assistant` tells
//! any program over the session bus (`docs/ASSISTANT.md`).

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use zbus::Connection;

const SERVICE: &str = "com.domicile_desktop.Assistant";
const PATH: &str = "/com/domicile_desktop/Assistant";
const INTERFACE: &str = "com.domicile_desktop.Assistant1";
/// The error it answers with when the keyring can't be used.
const NO_KEYRING: &str = "com.domicile_desktop.Assistant1.Error.Keyring";

/// Who is signed in.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum AssistantAccount {
    /// The keyring has not said yet.
    Unknown,
    SignedOut,
    /// The sign-in page is open.
    SigningIn,
    SignedIn {
        email: Option<String>,
    },
}

/// Who runs a model the user has an API key for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum AssistantProvider {
    Openai,
    Claude,
    Gemini,
    Openrouter,
}

/// Who is signed in, or `None` where the assistant is not installed.
pub fn account(bus: &Connection) -> Result<Option<AssistantAccount>, String> {
    let account: String = match called(bus, "Account", &()) {
        Err(zbus::Error::FDO(why)) if matches!(*why, zbus::fdo::Error::ServiceUnknown(_)) => {
            return Ok(None)
        }
        reply => reply.and_then(|reply| reply.body().deserialize()),
    }
    .map_err(|why| format!("the assistant did not say who is signed in: {why}"))?;
    serde_json::from_str(&account)
        .map(Some)
        .map_err(|why| format!("the assistant said {account}: {why}"))
}

/// Signs the user out of the assistant.
pub fn sign_out(bus: &Connection) -> Result<(), String> {
    called(bus, "SignOut", &())
        .map(|_| ())
        .map_err(|why| format!("the assistant did not sign out: {why}"))
}

/// Whose API keys the assistant has.
pub fn keys(bus: &Connection) -> Result<Vec<AssistantProvider>, String> {
    let keys: String = called(bus, "Keys", &())
        .and_then(|reply| reply.body().deserialize())
        .map_err(|why| format!("the assistant did not say whose keys it has: {why}"))?;
    serde_json::from_str(&keys).map_err(|why| format!("the assistant said {keys}: {why}"))
}

/// Gives the assistant the user's `key` for `provider`, or has it forget the
/// one it has.
pub fn set_key(
    bus: &Connection,
    provider: AssistantProvider,
    key: Option<&str>,
) -> Result<(), String> {
    let name = serde_json::to_value(provider).map_err(|why| why.to_string())?;
    let name = name.as_str().ok_or("a provider has a name")?;
    called(bus, "SetKey", &(name, key.unwrap_or_default()))
        .map(|_| ())
        .map_err(|why| match why {
            zbus::Error::MethodError(name, ..) if name == NO_KEYRING => {
                "Your keyring can't be used. Unlock it, then try again.".to_string()
            }
            why => format!("the assistant did not change its key: {why}"),
        })
}

fn called(
    bus: &Connection,
    member: &str,
    body: &(impl Serialize + zbus::zvariant::DynamicType),
) -> zbus::Result<zbus::Message> {
    zbus::block_on(bus.call_method(Some(SERVICE), PATH, Some(INTERFACE), member, body))
}
