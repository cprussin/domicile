//! Tidies dictated text on this computer. `domicile-tidy-speech` reads texts on
//! its stdin until it closes, and answers each with the text as it would be
//! written. It uses no network: `domicile-speech-models` downloads the model it
//! runs.
//!
//! Whoever starts it writes one [`message::Said`] a line and reads one
//! [`message::Message`] a line. The model can drop words it should not, so its
//! answers are the reader's to check. See `docs/SPEECH.md`.

pub mod answer;
pub mod message;
pub mod qwen3;
pub mod s1_mini;
