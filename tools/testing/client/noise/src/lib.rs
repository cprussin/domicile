//! Random input for tests, seeded so a run repeats.
//!
//! Most of it is what the reader expects, since a reader drops the rest at the
//! door; odd values are mixed in.

mod bytes;
mod json;
mod random;
mod runs;
mod words;

pub use bytes::damaged;
pub use json::Lines;
pub use random::Random;
pub use runs::{each_seed, number};
pub use words::{text, words_in};
