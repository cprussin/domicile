//! The desktops the assistant writes: a shell's project each, under
//! `$XDG_DATA_HOME/domicile/desktops/`.
//!
//! What it writes builds and runs, so it can write only sources. The
//! `package.json`, which says what the desktop may do and keeps its build in
//! its own directory, is this module's.

use std::io;
use std::path::{Path, PathBuf};

use domicile_host::made_desktops::{names, PICTURE};
use domicile_host::shell_answers::ShellAnswers;
use serde_json::{json, Value};

pub use domicile_host::made_desktops::ENTRY;

/// The longest file, in bytes. The model reads them back.
const LONGEST: usize = 256 * 1024;

const LONGEST_NAME: usize = 40;

const SOURCES: [&str; 4] = ["ts", "tsx", "css", "svg"];

/// What a desktop the assistant wrote may ask for (`docs/SHELL-PERMISSIONS.md`):
/// what a bar, a launcher and windows need, and nothing that reads the user's
/// own things.
pub const PERMISSIONS: [&str; 13] = [
    "apps",
    "battery",
    "bluetooth",
    "brightness",
    "browser",
    "displays",
    "icon-theme",
    "keep-awake",
    "media",
    "menus",
    "network",
    "notify",
    "sound",
];

/// Why a desktop could not be read or written, for the model to do better.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum Mistake {
    #[error("“{0}” can't be a desktop's name. Use up to 40 lowercase letters, digits and dashes, such as rainy-library.")]
    Name(String),
    #[error("There is no desktop named {0}.")]
    NoDesktop(String),
    #[error("The user changed what {0} may do, so only they can change or run it. Write one with another name.")]
    Theirs(String),
    #[error("“{0}” can't be written. Name a .ts, .tsx, .css or .svg file under src/, with no other dots.")]
    Path(String),
    #[error("A new desktop needs src/index.tsx.")]
    NoEntry,
    #[error("There is no {0}.")]
    NoFile(String),
    #[error("{0} is too long. Split it into files of up to 256 KB.")]
    TooLong(String),
    #[error("`find` is in the file {0} times. It has to be there once: add the lines around it.")]
    Finds(usize),
    #[error("A desktop you write can't have the permission “{0}”.")]
    Permission(String),
    #[error("The desktop's files can't be used: {0}")]
    Files(String),
}

impl From<io::Error> for Mistake {
    fn from(why: io::Error) -> Mistake {
        Mistake::Files(why.to_string())
    }
}

/// A desktop's sources, and what it may do, at one time.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Version {
    permissions: Vec<String>,
    files: Vec<(String, String)>,
    picture: Option<Vec<u8>>,
}

#[derive(Debug, Clone)]
pub struct Desktops {
    root: PathBuf,
    /// Which shells the user agreed to run ([`ShellAnswers`]).
    answers: PathBuf,
}

impl Desktops {
    pub fn at(root: PathBuf, answers: PathBuf) -> Desktops {
        Desktops { root, answers }
    }

    /// Their names, in order.
    pub fn list(&self) -> Result<Vec<String>, Mistake> {
        Ok(names(&self.root)?)
    }

    /// `name`'s sources, by path.
    pub fn read(&self, name: &str) -> Result<Vec<(String, String)>, Mistake> {
        let project = self.known(name)?;
        let mut files = Vec::new();
        let mut directories = vec![project.join("src")];
        while let Some(directory) = directories.pop() {
            for path in entries(&directory)? {
                let kind = path.symlink_metadata()?.file_type();
                let shown = path
                    .strip_prefix(&project)
                    .expect("it was found under the project")
                    .to_string_lossy()
                    .into_owned();
                if kind.is_dir() {
                    directories.push(path);
                } else if kind.is_file() && is_source(&shown) {
                    files.push((shown, std::fs::read_to_string(&path)?));
                }
            }
        }
        files.sort();
        Ok(files)
    }

    /// Writes `files` into the desktop `name`, over what is there and beside
    /// the rest, and makes `permissions`, if given, what it may use. Refused,
    /// it changes nothing.
    pub fn write(
        &self,
        name: &str,
        permissions: Option<&[String]>,
        files: &[(String, String)],
    ) -> Result<(), Mistake> {
        check_name(name)?;
        let project = self.root.join(name);
        if let Some(permission) = permissions
            .unwrap_or_default()
            .iter()
            .find(|permission| !PERMISSIONS.contains(&permission.as_str()))
        {
            return Err(Mistake::Permission(permission.clone()));
        }
        for (path, text) in files {
            check_source(&project, path)?;
            if text.len() > LONGEST {
                return Err(Mistake::TooLong(path.clone()));
            }
        }
        let had = if project.join("package.json").exists() {
            self.ours(name)?.1
        } else if files.iter().any(|(path, _)| path == ENTRY) {
            Vec::new()
        } else {
            return Err(Mistake::NoEntry);
        };
        for (path, text) in files {
            let path = project.join(path);
            let directory = path.parent().expect("a source is in a directory");
            std::fs::create_dir_all(directory)?;
            std::fs::write(&path, text)?;
        }
        let package = package(name, permissions.unwrap_or(&had));
        std::fs::write(project.join("package.json"), format!("{package:#}\n"))?;
        Ok(())
    }

    /// Puts `replace` where `find` is in `name`'s `path`.
    pub fn change(&self, name: &str, path: &str, find: &str, replace: &str) -> Result<(), Mistake> {
        let (project, _) = self.ours(name)?;
        check_source(&project, path)?;
        let file = project.join(path);
        if !file.is_file() {
            return Err(Mistake::NoFile(path.to_string()));
        }
        let text = std::fs::read_to_string(&file)?;
        let found = match find {
            "" => 0,
            find => text.matches(find).count(),
        };
        if found != 1 {
            return Err(Mistake::Finds(found));
        }
        let changed = text.replacen(find, replace, 1);
        if changed.len() > LONGEST {
            return Err(Mistake::TooLong(path.to_string()));
        }
        std::fs::write(&file, changed)?;
        Ok(())
    }

    /// `name` as it is now, for [`Desktops::put_back`].
    pub fn version(&self, name: &str) -> Result<Version, Mistake> {
        let (_, permissions) = self.ours(name)?;
        let files = self.read(name)?;
        let picture = match std::fs::read(self.root.join(name).join(PICTURE)) {
            Ok(picture) => Some(picture),
            Err(why) if why.kind() == io::ErrorKind::NotFound => None,
            Err(why) => return Err(why.into()),
        };
        Ok(Version {
            permissions,
            files,
            picture,
        })
    }

    /// Makes `name` what it was at `version`.
    pub fn put_back(&self, name: &str, version: &Version) -> Result<(), Mistake> {
        let (project, _) = self.ours(name)?;
        for (path, _) in self.read(name)? {
            if !version.files.iter().any(|(kept, _)| *kept == path) {
                std::fs::remove_file(project.join(path))?;
            }
        }
        self.write(name, Some(&version.permissions), &version.files)?;
        match &version.picture {
            Some(picture) => self.pictured(name, picture),
            None => Ok(()),
        }
    }

    /// What `name` may do, if the user was ever shown it or agreed to run it,
    /// as from Settings: they may run it now, or from the next start. One whose
    /// folder is gone may do nothing, and is still agreed to.
    pub fn was_shown(&self, name: &str) -> Result<Option<Vec<String>>, Mistake> {
        check_name(name)?;
        let project = self.root.join(name);
        let agreed = ShellAnswers::load(self.answers.clone())?
            .shells()
            .contains_key(&project.display().to_string());
        match (
            agreed || project.join(PICTURE).try_exists()?,
            project.join("package.json").try_exists()?,
        ) {
            (true, true) => Ok(Some(self.ours(name)?.1)),
            (true, false) => Ok(Some(Vec::new())),
            (false, _) => Ok(None),
        }
    }

    /// Keeps `picture`, a PNG, as how `name` looks.
    pub fn pictured(&self, name: &str, picture: &[u8]) -> Result<(), Mistake> {
        let (project, _) = self.ours(name)?;
        std::fs::write(project.join(PICTURE), picture)?;
        Ok(())
    }

    /// The project of `name`, for `domicile` to run its [`ENTRY`].
    pub fn project(&self, name: &str) -> Result<PathBuf, Mistake> {
        Ok(self.ours(name)?.0)
    }

    /// The project of `name`, which is there.
    fn known(&self, name: &str) -> Result<PathBuf, Mistake> {
        check_name(name)?;
        let project = self.root.join(name);
        match project.join("package.json").is_file() {
            true => Ok(project),
            false => Err(Mistake::NoDesktop(name.to_string())),
        }
    }

    /// The project of `name`, whose package is as this module writes it, and
    /// its permissions.
    fn ours(&self, name: &str) -> Result<(PathBuf, Vec<String>), Mistake> {
        let project = self.known(name)?;
        let text = std::fs::read_to_string(project.join("package.json"))?;
        let found: Option<Value> = serde_json::from_str(&text).ok();
        let permissions: Option<Vec<String>> = found
            .as_ref()
            .and_then(|found| found["domicile"]["permissions"].as_array())
            .and_then(|listed| {
                listed
                    .iter()
                    .map(|one| one.as_str().map(str::to_string))
                    .collect()
            });
        permissions
            .filter(|permissions| {
                permissions
                    .iter()
                    .all(|one| PERMISSIONS.contains(&one.as_str()))
                    && found == Some(package(name, permissions))
            })
            .map(|permissions| (project, permissions))
            .ok_or_else(|| Mistake::Theirs(name.to_string()))
    }
}

fn package(name: &str, permissions: &[String]) -> Value {
    json!({
        "name": name,
        "private": true,
        "type": "module",
        "domicile": {"permissions": permissions, "installs": false, "outside": false},
    })
}

fn check_name(name: &str) -> Result<(), Mistake> {
    let plain = (1..=LONGEST_NAME).contains(&name.len())
        && !name.starts_with('-')
        && name
            .bytes()
            .all(|byte| matches!(byte, b'a'..=b'z' | b'0'..=b'9' | b'-'));
    match plain {
        true => Ok(()),
        false => Err(Mistake::Name(name.to_string())),
    }
}

/// Whether `path` is a source the assistant may write in `project`.
fn check_source(project: &Path, path: &str) -> Result<(), Mistake> {
    let through_a_link = Path::new(path)
        .ancestors()
        .any(|part| project.join(part).is_symlink());
    match is_source(path) && !through_a_link {
        true => Ok(()),
        false => Err(Mistake::Path(path.to_string())),
    }
}

/// Whether `path` is of a source under `src/`. A name with more dots can be a
/// tool's settings, which run as the desktop builds.
fn is_source(path: &str) -> bool {
    let parts: Vec<&str> = path.split('/').collect();
    let [source, directories @ .., file] = parts.as_slice() else {
        return false;
    };
    let word = |part: &str| {
        !part.is_empty()
            && part
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
    };
    *source == "src"
        && directories.iter().all(|directory| word(directory))
        && file
            .split_once('.')
            .is_some_and(|(stem, ending)| word(stem) && SOURCES.contains(&ending))
}

/// What `directory` holds, or nothing when there is none.
fn entries(directory: &Path) -> Result<Vec<PathBuf>, Mistake> {
    match std::fs::read_dir(directory) {
        Ok(entries) => entries
            .map(|entry| Ok(entry?.path()))
            .collect::<Result<_, _>>(),
        Err(why) if why.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(why) => Err(why.into()),
    }
}
