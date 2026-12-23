//! Downloads the models `domicile-speech` and `domicile-voice` run. A program
//! of its own, so the one that hears the microphone never uses the network. See
//! `docs/SPEECH.md`.

pub mod curl;
pub mod install;
pub mod sources;
