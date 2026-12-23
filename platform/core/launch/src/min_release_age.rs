//! Reads `min_release_age` from the config, for the commands that install a
//! shell. The compositor reads the other keys, and reports what is wrong in
//! them.

use serde::Deserialize;

#[derive(Deserialize)]
struct Wait {
    min_release_age: Option<u32>,
}

/// The days the JSON config `text` waits for a new version, if any.
pub fn min_release_age(text: &str) -> Result<Option<u32>, String> {
    serde_json::from_str::<Wait>(text)
        .map(|wait| wait.min_release_age)
        .map_err(|why| format!("cannot read min_release_age: {why}"))
}
