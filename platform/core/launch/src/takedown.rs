//! Telling the user that the shell they run was taken out of the gallery.
//!
//! The desktop reads the gallery's index while an npm package is its shell,
//! and opens Settings on why the package was taken down. The user decides
//! whether to leave it. See `docs/SETTINGS.md`.

use std::collections::BTreeSet;
use std::time::Duration;

use serde::Deserialize;

/// The gallery's index, which the site serves.
pub const INDEX: &str = "https://domicile-desktop.com/v1/shells.json";

/// How often the index is read. A shell is taken down because it does harm, so
/// a day would be too long.
pub const EVERY: Duration = Duration::from_secs(60 * 60);

/// The packages the user was told about since the desktop started.
#[derive(Debug, Default)]
pub struct Takedowns {
    told: BTreeSet<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Index {
    taken_down: Vec<TakenDown>,
}

#[derive(Deserialize)]
struct TakenDown {
    package: String,
    slug: String,
}

impl Takedowns {
    /// Opens the page of the shell run as `spec` with `open`, if the index
    /// `fetch` reads says it was taken down.
    ///
    /// Asks for the whole index, so the site never learns which shell this is.
    pub fn check(
        &mut self,
        spec: &str,
        fetch: &dyn Fn() -> Result<Vec<u8>, String>,
        open: &dyn Fn(&str) -> Result<(), String>,
    ) -> Result<(), String> {
        let Some(package) = on_npm(spec).filter(|package| !self.told.contains(*package)) else {
            return Ok(());
        };
        let index = fetch().map_err(|why| format!("cannot read the shell gallery: {why}"))?;
        let index: Index = serde_json::from_slice(&index)
            .map_err(|why| format!("the shell gallery's answer cannot be read: {why}"))?;
        if let Some(gone) = index
            .taken_down
            .iter()
            .find(|shell| shell.package == package)
        {
            open(&format!("domicile://settings/shells/{}", gone.slug))?;
            self.told.insert(package.to_string());
        }
        Ok(())
    }
}

/// The npm package `spec` names, without its version. `None` for a path, a
/// `github:` repository, or one of Domicile's own shells.
fn on_npm(spec: &str) -> Option<&str> {
    let named = spec.strip_prefix("npm:").unwrap_or(spec);
    let package = match named.rfind('@') {
        // The `@` a scope starts with is no version's.
        None | Some(0) => named,
        Some(at) => &named[..at],
    };
    (!package.contains(':') && !package.starts_with(['/', '.', '~']))
        .then_some(package)
        .filter(|package| !package.starts_with("@domicile-desktop/"))
}
