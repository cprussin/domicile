//! The origins a shell's page may load from, as its `package.json` names
//! them.

use domicile_protocol::is_origin;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// An origin a shell's page may load from, such as `https://api.example.com`.
///
/// The engine writes it into the page's Content-Security-Policy, so it is only
/// ever a scheme, a host and maybe a port, spelled as a URL serializes them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(try_from = "String", into = "String")]
#[schemars(inline, with = "String")]
pub struct ShellOrigin(String);

/// The text is not an origin a shell may name.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error(
    "'{0}' is not an origin a shell may load from. Write a scheme (https, \
     http, wss or ws), a lowercase name or IPv4 address and a port if it is \
     not the scheme's own, as in https://api.example.com, with no path and no \
     wildcard."
)]
pub struct NotAnOrigin(String);

impl ShellOrigin {
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl TryFrom<String> for ShellOrigin {
    type Error = NotAnOrigin;

    fn try_from(text: String) -> Result<Self, NotAnOrigin> {
        if is_origin(&text) {
            Ok(Self(text))
        } else {
            Err(NotAnOrigin(text))
        }
    }
}

impl From<ShellOrigin> for String {
    fn from(origin: ShellOrigin) -> Self {
        origin.0
    }
}
