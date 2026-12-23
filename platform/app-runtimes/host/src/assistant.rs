//! The assistant's ChatGPT sign-in, as `domicile-assistant` tells any program
//! over the session bus (`docs/ASSISTANT.md`).

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use zbus::Connection;

const SERVICE: &str = "com.domicile_desktop.Assistant";
const PATH: &str = "/com/domicile_desktop/Assistant";
const INTERFACE: &str = "com.domicile_desktop.Assistant1";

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

/// Who is signed in, or `None` where the assistant is not installed.
pub fn account(bus: &Connection) -> Result<Option<AssistantAccount>, String> {
    let account: String = match called(bus, "Account") {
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
    called(bus, "SignOut")
        .map(|_| ())
        .map_err(|why| format!("the assistant did not sign out: {why}"))
}

fn called(bus: &Connection, member: &str) -> zbus::Result<zbus::Message> {
    zbus::block_on(bus.call_method(Some(SERVICE), PATH, Some(INTERFACE), member, &()))
}
