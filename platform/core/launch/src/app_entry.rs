//! The module `domicile open --app` is given, as the engine serves it: the
//! directory it is in and its name there. See
//! `docs/architecture/APP-MODULES.md`.

use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};

/// An app module, resolved.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppEntry {
    /// The directory served at the app's address. Canonical, because the
    /// engine names the app's origin after it: one directory is one app.
    /// [`at_a_kept_address`] gives Domicile's own apps a link instead.
    pub root: PathBuf,
    /// The module's file name under `root`.
    pub module: PathBuf,
}

/// Resolves `entry` against `cwd`, following links. The desktop does not share
/// this working directory.
pub fn app_entry(entry: &Path, cwd: &Path) -> Result<AppEntry, String> {
    let file = cwd
        .join(entry)
        .canonicalize()
        .map_err(|why| format!("cannot find the app module {}: {why}", entry.display()))?;
    if !file.is_file() {
        return Err(format!(
            "{} is not a file. An app is the JavaScript module whose main export \
             Domicile calls.",
            entry.display()
        ));
    }
    match (file.parent(), file.file_name()) {
        (Some(root), Some(module)) => Ok(AppEntry {
            root: root.to_path_buf(),
            module: PathBuf::from(module),
        }),
        _ => unreachable!("a canonical file has a directory and a name"),
    }
}

/// `entry`, of Domicile's own app `name`, at a root that stays the same when an
/// update installs the app elsewhere, as every one does with Nix: a link in
/// `state`, Domicile's state directory.
///
/// The engine names the app's origin after its root, so without it an update
/// loses what the app stored, such as the Scanner's unsaved pages.
pub fn at_a_kept_address(entry: AppEntry, name: &str, state: &Path) -> Result<AppEntry, String> {
    let links = state.join("app-modules");
    let link = links.join(name);
    if !std::fs::read_link(&link).is_ok_and(|to| to == entry.root) {
        // Made beside it and renamed over it, so an open window's files are
        // always there.
        let beside = links.join(format!(".{name}.{}", std::process::id()));
        std::fs::create_dir_all(&links)
            .and_then(|()| symlink(&entry.root, &beside))
            .and_then(|()| std::fs::rename(&beside, &link))
            .map_err(|why| format!("cannot link {}: {why}", link.display()))?;
    }
    Ok(AppEntry {
        root: link,
        ..entry
    })
}
