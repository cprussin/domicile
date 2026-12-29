//! Reads what a shell's `package.json` says of it, as the builder does for an
//! installed package: the prebuilt module, as in
//! `"domicile": { "shell": "dist/shell.js" }`, the `origins` its page may load
//! from, the `permissions` it has and the `reasons` it wants them, and the
//! `sites` it has some for one at a time.

use std::collections::BTreeMap;
use std::io;
use std::path::{Component, Path, PathBuf};

use domicile_control::shell_origin::ShellOrigin;
use domicile_protocol::{ListedSite, Permission, ShellPackage, Site};
use serde::{Deserialize, Deserializer};

use crate::shell_path::ShellPathError;

#[derive(Deserialize)]
struct Manifest {
    name: Option<String>,
    domicile: Option<Domicile>,
}

#[derive(Default, Deserialize)]
struct Domicile {
    shell: Option<String>,
    #[serde(default)]
    origins: Vec<ShellOrigin>,
    /// `null` is refused, not read as no list, which allows everything.
    #[serde(default, deserialize_with = "listed")]
    permissions: Option<Vec<Permission>>,
    #[serde(default)]
    reasons: BTreeMap<Permission, String>,
    #[serde(default)]
    sites: BTreeMap<Site, OnSite>,
}

/// What `sites` says of one site.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct OnSite {
    reason: Option<String>,
}

fn listed<'de, D: Deserializer<'de>>(list: D) -> Result<Option<Vec<Permission>>, D::Error> {
    Vec::deserialize(list).map(Some)
}

/// What a shell's `package.json` lets it do.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Allowed {
    pub origins: Vec<ShellOrigin>,
    /// Named by the directory the `package.json` is in, or by the shell's own
    /// file ([`allowed_for`]).
    pub package: ShellPackage,
}

/// The nearest directory above `file` with a `package.json`.
fn project_of(
    file: &Path,
    read: &dyn Fn(&Path) -> io::Result<String>,
) -> Result<Option<PathBuf>, ShellPathError> {
    without_parents(file)
        .ancestors()
        .skip(1)
        .find_map(|directory| {
            manifest_text(directory, read)
                .map(|text| text.map(|_| directory.to_path_buf()))
                .transpose()
        })
        .transpose()
}

/// The text of the `package.json` in `directory`, `None` when there is none.
/// Refuses one that can't be read: taking it for no file would allow the
/// shell everything.
fn manifest_text(
    directory: &Path,
    read: &dyn Fn(&Path) -> io::Result<String>,
) -> Result<Option<String>, ShellPathError> {
    let file = directory.join("package.json");
    match read(&file) {
        Ok(text) => Ok(Some(text)),
        Err(why) if why.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(why) => Err(ShellPathError::Manifest {
            file: file.display().to_string(),
            why: why.to_string(),
        }),
    }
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

/// The `package.json` in `directory`. `None` when there is no file. Refuses one
/// that does not parse.
fn declared(
    directory: &Path,
    read: &dyn Fn(&Path) -> io::Result<String>,
) -> Result<Option<Manifest>, ShellPathError> {
    manifest_text(directory, read)?
        .map(|text| serde_json::from_str::<Manifest>(&text))
        .transpose()
        .map_err(|why| ShellPathError::Manifest {
            file: directory.join("package.json").display().to_string(),
            why: why.to_string(),
        })
}

/// The module the `package.json` in `directory` names, absolute.
///
/// `None` when there is no `package.json` or it names no shell. Refuses one
/// that does not parse.
pub fn declared_shell(
    directory: &Path,
    read: &dyn Fn(&Path) -> io::Result<String>,
) -> Result<Option<PathBuf>, ShellPathError> {
    Ok(declared(directory, read)?
        .and_then(|manifest| manifest.domicile?.shell)
        .map(|shell| directory.join(shell).components().collect()))
}

/// What the `package.json` in `directory` allows its shell. One without a
/// `domicile` field, or no file, names no origins and has no list of
/// permissions.
pub fn allowed_in(
    directory: &Path,
    read: &dyn Fn(&Path) -> io::Result<String>,
) -> Result<Allowed, ShellPathError> {
    let (name, domicile) = declared(directory, read)?
        .map(|manifest| (manifest.name, manifest.domicile))
        .unwrap_or_default();
    let domicile = domicile.unwrap_or_default();
    Ok(Allowed {
        origins: domicile.origins,
        package: ShellPackage {
            spec: directory.display().to_string(),
            // The name is an argument of the engine's, which can't hold a NUL.
            name: name.map(|name| name.replace(char::is_control, "")),
            bundled: false,
            permissions: domicile.permissions,
            publisher: None,
            sites: domicile
                .sites
                .into_iter()
                .map(|(site, listed)| ListedSite {
                    site,
                    reason: listed.reason,
                })
                .collect(),
            reasons: domicile.reasons,
        },
    })
}

/// What the shell at `file` is allowed: what the nearest `package.json` above
/// it says, as the builder reads it for an entry. One that says it is a
/// shell's names the package by its directory. Any other's directory, such as
/// one of downloads, can hold more shells than the one the user agrees to, so
/// `file` names its own.
pub fn allowed_for(
    file: &Path,
    read: &dyn Fn(&Path) -> io::Result<String>,
) -> Result<Allowed, ShellPathError> {
    let directory = project_of(file, read)?.unwrap_or_else(|| {
        file.parent()
            .expect("a file is in a directory")
            .to_path_buf()
    });
    let allowed = allowed_in(&directory, read)?;
    let is_a_shells =
        declared(&directory, read)?.is_some_and(|manifest| manifest.domicile.is_some());
    Ok(match is_a_shells {
        true => allowed,
        false => Allowed {
            package: ShellPackage {
                spec: without_parents(file).display().to_string(),
                ..allowed.package
            },
            ..allowed
        },
    })
}

/// Whether the nearest `package.json` above `file` names it as its shell.
pub fn is_declared_shell(
    file: &Path,
    read: &dyn Fn(&Path) -> io::Result<String>,
) -> Result<bool, ShellPathError> {
    let Some(project) = project_of(file, read)? else {
        return Ok(false);
    };
    Ok(declared_shell(&project, read)?
        .is_some_and(|module| without_parents(&module) == without_parents(file)))
}
