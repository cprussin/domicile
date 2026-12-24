//! The browsing history of the other Chromium-based browsers on the computer,
//! which the History app imports (`docs/HISTORY.md`).
//!
//! [`sources`] finds each browser's profiles, and [`Snapshot`] reads one's
//! visits. Nothing is written beside a browser's own files.

mod regular_file;
mod snapshot;
mod sources;

pub use snapshot::{Mark, Snapshot, SnapshotError, Visit};
pub use sources::{sources, Source};
