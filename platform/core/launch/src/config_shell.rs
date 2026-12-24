//! The shell a JSON config names, for a run that is given none.

use std::path::Path;

/// The `shell` key of the JSON config at `config`, if it has one, or why it
/// cannot be read. The compositor reads the other keys.
pub fn shell_in(config: &Path) -> Result<Option<String>, String> {
    if config
        .extension()
        .is_none_or(|extension| extension != "json")
    {
        return Ok(None);
    }
    let text = std::fs::read_to_string(config)
        .map_err(|why| format!("cannot read the config {}: {why}", config.display()))?;
    let value: serde_json::Value = serde_json::from_str(&text)
        .map_err(|why| format!("the config {} does not parse: {why}", config.display()))?;
    Ok(value
        .get("shell")
        .and_then(|shell| shell.as_str())
        .map(str::to_string))
}
