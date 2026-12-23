//! Reads what a shell's `package.json` says of it, as the builder does for an
//! installed package: the prebuilt module, as in
//! `"domicile": { "shell": "dist/shell.js" }`, and the `origins` its page may
//! load from.

use std::path::{Component, Path, PathBuf};

use domicile_control::shell_origin::ShellOrigin;
use serde::Deserialize;

use crate::shell_path::ShellPathError;

#[derive(Deserialize)]
struct Manifest {
    domicile: Option<Domicile>,
}

#[derive(Deserialize)]
struct Domicile {
    shell: Option<String>,
    #[serde(default)]
    origins: Vec<ShellOrigin>,
}

/// The nearest directory above `file` with a `package.json`.
fn project_of(file: &Path, read: &dyn Fn(&Path) -> Option<String>) -> Option<PathBuf> {
    without_parents(file)
        .ancestors()
        .skip(1)
        .find(|directory| read(&directory.join("package.json")).is_some())
        .map(Path::to_path_buf)
}

/// `path` with each `..` taking away the component before it. `ancestors`
/// would otherwise climb from `/a/../b/shell.js` into `/a`, another shell's.
fn without_parents(path: &Path) -> PathBuf {
    path.components()
        .fold(PathBuf::new(), |mut above, component| {
            if component == Component::ParentDir {
                above.pop();
            } else {
                above.push(component);
            }
            above
        })
}

/// The `domicile` field of the `package.json` in `directory`. `None` when
/// there is no file or no field. Refuses one that does not parse.
fn declared(
    directory: &Path,
    read: &dyn Fn(&Path) -> Option<String>,
) -> Result<Option<Domicile>, ShellPathError> {
    let file = directory.join("package.json");
    let Some(text) = read(&file) else {
        return Ok(None);
    };
    let manifest: Manifest =
        serde_json::from_str(&text).map_err(|why| ShellPathError::Manifest {
            file: file.display().to_string(),
            why: why.to_string(),
        })?;
    Ok(manifest.domicile)
}

/// The module the `package.json` in `directory` names, absolute.
///
/// `None` when there is no `package.json` or it names no shell. Refuses one
/// that does not parse.
pub fn declared_shell(
    directory: &Path,
    read: &dyn Fn(&Path) -> Option<String>,
) -> Result<Option<PathBuf>, ShellPathError> {
    Ok(declared(directory, read)?
        .and_then(|domicile| domicile.shell)
        .map(|shell| directory.join(shell).components().collect()))
}

/// The origins the `package.json` in `directory` names.
pub fn origins_in(
    directory: &Path,
    read: &dyn Fn(&Path) -> Option<String>,
) -> Result<Vec<ShellOrigin>, ShellPathError> {
    Ok(declared(directory, read)?
        .map(|domicile| domicile.origins)
        .unwrap_or_default())
}

/// The origins the shell at `file` may load from: those the nearest
/// `package.json` above it names, as the builder reads them for an entry.
pub fn declared_origins(
    file: &Path,
    read: &dyn Fn(&Path) -> Option<String>,
) -> Result<Vec<ShellOrigin>, ShellPathError> {
    project_of(file, read).map_or_else(|| Ok(Vec::new()), |project| origins_in(&project, read))
}

/// Whether the nearest `package.json` above `file` names it as its shell.
pub fn is_declared_shell(
    file: &Path,
    read: &dyn Fn(&Path) -> Option<String>,
) -> Result<bool, ShellPathError> {
    let Some(project) = project_of(file, read) else {
        return Ok(false);
    };
    Ok(declared_shell(&project, read)?
        .is_some_and(|module| without_parents(&module) == without_parents(file)))
}
