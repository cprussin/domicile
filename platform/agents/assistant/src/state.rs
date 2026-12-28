//! What the shell shows of the assistant.

use serde::Serialize;

use crate::provider::Provider;
use crate::Failure;

/// Everything the shell draws, as `State` answers it in JSON.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize)]
pub struct State {
    pub account: Who,
    /// Whose API keys the user has.
    pub keys: Vec<Provider>,
    pub phase: Phase,
    /// The conversation, oldest first.
    pub entries: Vec<Entry>,
    /// The step waiting on the user, while `phase` is [`Phase::Asking`].
    pub ask: Option<Ask>,
    /// The call under way.
    pub call: Option<Called>,
    /// Why the last thing the user asked for did not get done.
    pub failure: Option<Shown>,
}

/// The user's ChatGPT sign-in.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Who {
    /// The keyring has not said yet.
    #[default]
    Unknown,
    SignedOut,
    /// The sign-in page is open.
    SigningIn,
    SignedIn {
        email: Option<String>,
    },
}

/// What the assistant is doing.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Phase {
    #[default]
    Idle,
    /// Thinking, or using the desk.
    Working,
    /// Waiting on the user, about [`State::ask`].
    Asking,
}

/// A call the user talks on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Called {
    Connecting,
    On {
        /// What they said that nothing was done about yet.
        heard: String,
    },
}

/// One line of the conversation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Entry {
    /// What the user asked.
    You { text: String },
    /// What the assistant said, growing as it comes.
    Said { text: String },
    /// Something it did on the desk, in its own words.
    Did { text: String, status: Status },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Status {
    Running,
    Done,
    /// It did not work, or the user did not allow it.
    Failed,
}

/// A step that waits for the user.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Ask {
    /// Answers this ask and no other.
    pub id: String,
    /// The step, as the desk read it off the window.
    pub what: String,
    /// What the assistant typed in that window since the last such step.
    pub wrote: Vec<String>,
    /// The steps a yes could cover from here on, in words. The step itself
    /// when it is only that one.
    pub again: Option<String>,
}

/// A [`Failure`], for the shell.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Shown {
    pub kind: Kind,
    /// The words that came with it, for one the shell has none for.
    pub detail: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Kind {
    SignedOut,
    Key,
    LimitReached,
    Unreachable,
    Refused,
    Desk,
    Keyring,
    Sound,
}

impl From<&Failure> for Shown {
    fn from(failure: &Failure) -> Shown {
        Shown {
            kind: match failure {
                Failure::SignedOut => Kind::SignedOut,
                Failure::Key(_) => Kind::Key,
                Failure::LimitReached => Kind::LimitReached,
                Failure::Unreachable(_) => Kind::Unreachable,
                Failure::Refused(_) | Failure::TooLong(_) => Kind::Refused,
                Failure::Desk(_) => Kind::Desk,
                Failure::Keyring(_) => Kind::Keyring,
                Failure::Sound(_) => Kind::Sound,
            },
            detail: failure.to_string(),
        }
    }
}
