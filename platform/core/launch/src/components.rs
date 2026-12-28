//! Finds the compositor and engine next to the `domicile` binary.
//!
//! ```text
//! <prefix>/bin/domicile
//! <prefix>/bin/domicile-compositor
//! <prefix>/libexec/domicile/engine     the Chromium tree, `chrome` inside it
//! <prefix>/libexec/domicile/own-screen the page Domicile asks the user with
//! ```
//!
//! `current_exe` resolves symlinks, so a binary run from `~/.nix-profile`
//! finds its siblings in the store.

use std::ffi::OsString;
use std::os::unix::process::CommandExt as _;
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};

/// A component missing next to the binary and not set in the environment.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error(
    "no {what} at {}, and {variable} is not set. The components ship beside \
     `domicile`; set {variable} to point at one built somewhere else.",
    .looked.display()
)]
pub struct Missing {
    pub what: &'static str,
    pub looked: PathBuf,
    pub variable: &'static str,
}

/// Paths to the engine, the compositor and the page of Domicile's own screen.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Components {
    /// The directory holding `chrome`.
    pub engine: PathBuf,
    pub compositor: PathBuf,
    /// The directory holding the page's `index.html`. See
    /// `docs/architecture/OWN-SCREEN.md`.
    pub own_screen: PathBuf,
}

/// Resolves each component from the running binary's path.
///
/// Paths from the environment are not checked: a build may not have produced
/// them yet, and a failure to run them reports a better error.
pub fn components(
    binary: &Path,
    env: &dyn Fn(&str) -> Option<String>,
    exists: &dyn Fn(&Path) -> bool,
) -> Result<Components, Missing> {
    let bin = binary.parent().unwrap_or_else(|| Path::new("."));
    Ok(Components {
        compositor: one(
            "compositor",
            "DOMICILE_COMPOSITOR",
            bin.join("domicile-compositor"),
            env,
            exists,
        )?,
        engine: engine(binary, env, exists)?,
        own_screen: one(
            "page for Domicile's own screen",
            "DOMICILE_OWN_SCREEN",
            libexec(binary).join("own-screen"),
            env,
            exists,
        )?,
    })
}

/// The engine alone: `DOMICILE_ENGINE`, or `libexec/domicile/engine`.
pub fn engine(
    binary: &Path,
    env: &dyn Fn(&str) -> Option<String>,
    exists: &dyn Fn(&Path) -> bool,
) -> Result<PathBuf, Missing> {
    one(
        "engine",
        "DOMICILE_ENGINE",
        libexec(binary).join("engine"),
        env,
        exists,
    )
}

/// The shell builder: `DOMICILE_BUILDER`, or `libexec/domicile/builder`.
///
/// Separate from [`components`] so a prebuilt shell can run without one.
pub fn builder(
    binary: &Path,
    env: &dyn Fn(&str) -> Option<String>,
    exists: &dyn Fn(&Path) -> bool,
) -> Result<PathBuf, Missing> {
    one(
        "shell builder",
        "DOMICILE_BUILDER",
        libexec(binary).join("builder"),
        env,
        exists,
    )
}

/// The project `file`, an absolute path, is in, as the builder finds it
/// (`tools/builder/src/project.ts`). The builder runs there: tools a vite
/// config adds, such as Tailwind, look for their own config in the working
/// directory.
pub fn project_of<'a>(file: &'a Path, exists: &dyn Fn(&Path) -> bool) -> &'a Path {
    let own = file.parent().unwrap_or_else(|| Path::new("/"));
    own.ancestors()
        .find(|directory| exists(&directory.join("package.json")))
        .unwrap_or(own)
}

/// What runs an Electron app's main process: `DOMICILE_ELECTRON_HOST`, or
/// `libexec/domicile/electron-host`. See `docs/architecture/ELECTRON-APPS.md`.
pub fn electron_host(
    binary: &Path,
    env: &dyn Fn(&str) -> Option<String>,
    exists: &dyn Fn(&Path) -> bool,
) -> Result<PathBuf, Missing> {
    one(
        "Electron app host",
        "DOMICILE_ELECTRON_HOST",
        libexec(binary).join("electron-host"),
        env,
        exists,
    )
}

/// The Perfetto install `domicile trace` records with, holding `bin/traced`
/// and `bin/perfetto`: `DOMICILE_PERFETTO`, or `libexec/domicile/perfetto`,
/// which only the Nix package ships, or the machine's own, in `/usr`.
pub fn perfetto(
    binary: &Path,
    env: &dyn Fn(&str) -> Option<String>,
    exists: &dyn Fn(&Path) -> bool,
) -> Result<PathBuf, Missing> {
    one(
        "Perfetto",
        "DOMICILE_PERFETTO",
        libexec(binary).join("perfetto"),
        env,
        exists,
    )
    .or_else(|missing| {
        if exists(Path::new("/usr/bin/traced")) && exists(Path::new("/usr/bin/perfetto")) {
            Ok(PathBuf::from("/usr"))
        } else {
            Err(missing)
        }
    })
}

/// The directory of Domicile's prebuilt shell `name`, under
/// `DOMICILE_SHELLS` or `libexec/domicile/shells`.
pub fn our_shell(
    binary: &Path,
    name: &str,
    env: &dyn Fn(&str) -> Option<String>,
    exists: &dyn Fn(&Path) -> bool,
) -> Result<PathBuf, Missing> {
    let shells = env("DOMICILE_SHELLS")
        .map(PathBuf::from)
        .unwrap_or_else(|| libexec(binary).join("shells"));
    let root = shells.join(name);
    if exists(&root.join("shell.js")) {
        Ok(root)
    } else {
        Err(Missing {
            looked: root,
            variable: "DOMICILE_SHELLS",
            what: "shell of Domicile's by that name",
        })
    }
}

/// The entry module of Domicile's own app `name`, `<name>/<name>.js` in
/// `DOMICILE_APP_MODULES` or `libexec/domicile/app-modules`. See
/// `docs/architecture/APP-MODULES.md`.
pub fn app_module(
    binary: &Path,
    name: &str,
    env: &dyn Fn(&str) -> Option<String>,
    exists: &dyn Fn(&Path) -> bool,
) -> Result<PathBuf, Missing> {
    let root = match env("DOMICILE_APP_MODULES") {
        Some(named) => PathBuf::from(named).join(name),
        None => one(
            "app of Domicile's by that name",
            "DOMICILE_APP_MODULES",
            libexec(binary).join("app-modules").join(name),
            env,
            exists,
        )?,
    };
    Ok(root.join(format!("{name}.js")))
}

/// Runs `domicile open --app domicile://<name>/<page>`, the address of
/// Domicile's own app `name`, in place of this process: what `domicile-history`
/// and `domicile-settings` do. Given `--help`, prints `help` instead. Otherwise
/// returns only on failure, having said why on stderr as `command`.
#[allow(
    clippy::print_stderr,
    clippy::print_stdout,
    reason = "a command: what it says is for the person or program that ran it"
)]
pub fn open_own_app(command: &str, name: &str, help: &str, page: Option<OsString>) -> ExitCode {
    if std::env::args_os()
        .nth(1)
        .is_some_and(|word| word == "--help" || word == "-h")
    {
        println!("{help}");
        return ExitCode::SUCCESS;
    }
    let binary = match std::env::current_exe() {
        Ok(binary) => binary,
        Err(why) => {
            eprintln!("{command}: cannot find myself: {why}");
            return ExitCode::FAILURE;
        }
    };
    let mut address = OsString::from(format!("domicile://{name}/"));
    if let Some(page) = page {
        address.push(page);
    }
    let domicile = binary.with_file_name("domicile");
    let why = Command::new(&domicile)
        .arg("open")
        .arg("--app")
        .arg(address)
        .exec();
    eprintln!("{command}: could not run {}: {why}", domicile.display());
    ExitCode::FAILURE
}

/// The file naming the installed version and commit: `libexec/domicile/version`.
/// `distro/stage.sh` writes it, for the flake's package too.
pub fn version_file(binary: &Path) -> PathBuf {
    libexec(binary).join("version")
}

/// The `libexec/domicile` directory next to `binary`'s `bin`.
fn libexec(binary: &Path) -> PathBuf {
    binary
        .parent()
        .and_then(Path::parent)
        .unwrap_or_else(|| Path::new("."))
        .join("libexec")
        .join("domicile")
}

/// The path from `variable`, or `beside` if it exists.
fn one(
    what: &'static str,
    variable: &'static str,
    beside: PathBuf,
    env: &dyn Fn(&str) -> Option<String>,
    exists: &dyn Fn(&Path) -> bool,
) -> Result<PathBuf, Missing> {
    match env(variable) {
        Some(named) => Ok(PathBuf::from(named)),
        None if exists(&beside) => Ok(beside),
        None => Err(Missing {
            looked: beside,
            variable,
            what,
        }),
    }
}
