//! Random input for tests, seeded so a run repeats.
//!
//! Most of it is what the reader expects, since a reader drops the rest at the
//! door; odd values are mixed in.

mod json;
mod random;
mod words;

pub use json::Lines;
pub use random::Random;
pub use words::{text, words_in};
