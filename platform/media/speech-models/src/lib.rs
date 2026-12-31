//! Downloads the models `domicile-transcribe` and `domicile-tidy-speech` run. A
//! program of its own, so the ones that hear the microphone and read what was
//! said never use the network. See
//! `docs/SPEECH.md`.

pub mod curl;
pub mod install;
