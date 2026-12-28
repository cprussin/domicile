//! The desk's built-in assistant.
//!
//! `domicile-assistant` runs beside the desk. The shell hands it what the user
//! asked ([`service`]); it thinks with the user's ChatGPT plan or API key ([`model`]) and
//! works the desk through `domicile mcp --ask-first` ([`desk`]), as any other
//! agent does. It also makes desktops of its own ([`maker`]). See `docs/ASSISTANT.md`.

pub mod account;
pub mod call;
pub mod claude;
pub mod desk;
pub mod desktops;
pub mod gemini;
pub mod guide;
mod hidden_desk;
pub mod http;
pub mod keyring;
pub mod live;
pub mod maker;
pub mod model;
pub mod phone;
pub mod provider;
pub mod responses;
pub mod service;
pub mod showing;
pub mod signin;
pub mod state;
pub mod talk;
pub mod tryout;
pub mod turn;
pub mod watchdog;

/// Why the assistant could not go on, for the shell to put into words.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum Failure {
    /// Nobody is signed in, or OpenAI ended the sign-in.
    #[error("sign in with ChatGPT")]
    SignedOut,
    /// A provider has no API key of the user's, or refused it.
    #[error("{0}")]
    Key(String),
    /// The plan's use is spent for now.
    #[error("your ChatGPT plan's limit is reached")]
    LimitReached,
    /// The model can't be reached.
    #[error("the model can't be reached: {0}")]
    Unreachable(String),
    /// OpenAI, or the model's provider, answered with an error.
    #[error("{0}")]
    Refused(String),
    /// The conversation is more than the model takes.
    #[error("{0}")]
    TooLong(String),
    /// The desk's tools can't be used.
    #[error("the desk can't be used: {0}")]
    Desk(String),
    /// The keyring can't keep the sign-in.
    #[error("the keyring can't be used: {0}")]
    Keyring(String),
    /// A call has no microphone or speakers.
    #[error("the microphone or the speakers can't be used: {0}")]
    Sound(String),
}
