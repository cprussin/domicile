//! Text to speech on this computer. `domicile-voice` reads aloud what it is
//! told to, with no network: `domicile-speech-model voice` downloads the model
//! it runs.
//!
//! Whoever starts it writes one [`message::Command`] a line to its stdin and
//! reads one [`message::Message`] a line on its stdout. See `docs/SPEECH.md`.

pub mod breaths;
pub mod loudspeaker;
pub mod message;
pub mod model_files;
pub mod moments;
pub mod phone;
pub mod pocket;
pub mod states;
pub mod tokens;
