//! Reads `min_release_age` from the config, for the commands that install a
//! shell. The compositor reads the other keys, and reports what is wrong in
//! them.

use std::path::Path;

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

/// [`min_release_age`] in the JSON config at `config`.
pub fn wait_in(config: &Path) -> Result<Option<u32>, String> {
    std::fs::read_to_string(config)
        .map_err(|why| why.to_string())
        .and_then(|text| min_release_age(&text))
        .map_err(|why| format!("{}: {why}", config.display()))
}

/// [`wait_in`] for a desktop that runs. The `config` it names is missing until
/// the user changes a setting, and sets no wait then.
pub fn wait_while_running(config: &Path) -> Result<Option<u32>, String> {
    match config.try_exists() {
        Ok(false) => Ok(None),
        Ok(true) | Err(_) => wait_in(config),
    }
}

/// [`wait_in`] for a desktop that starts with `config`. One that may start on
/// `last` while `config` has a mistake (`crate::last_config`) waits as `last`
/// says, or not at all on the defaults, as the compositor does.
pub fn wait_at_start(config: Option<&Path>, last: Option<&Path>) -> Result<Option<u32>, String> {
    match (config.map_or(Ok(None), wait_in), last) {
        (Err(_), Some(last)) => Ok(wait_in(last).unwrap_or(None)),
        (wait, _) => wait,
    }
}
