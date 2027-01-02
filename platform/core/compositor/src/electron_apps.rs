//! Writes the desktop entries and `PATH` scripts that run the installed
//! Electron apps on the engine: at startup, on each reload that changes
//! `electron`, and when a shell lists the apps after one was installed. See
//! `domicile_host::electron_entries`.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::SystemTime;

use tracing::{debug, error, info};

use domicile_config::ElectronConfig;
use domicile_host::electron_entries::{write_electron_entries, Why};
use domicile_launch::electron_app::electron_app;
use domicile_launch::installed_electron_apps::{installed_electron_apps, on_the_engine};
use domicile_xdg::base_dirs::{home, process_env, BaseDir};
use domicile_xdg::data_dirs::data_dirs;
use domicile_xdg::desktop_entry::application_dirs;

use crate::spawning::the_path;

/// The entries that run Electron apps on the engine, and what they were
/// written from.
pub struct ElectronEntries {
    /// Where they go: entries in `applications/`, scripts in `bin/`.
    out: PathBuf,
    application_dirs: Vec<PathBuf>,
    /// The data home's `applications`, whose entries no copy can override.
    data_home: Option<PathBuf>,
    path_dirs: Vec<PathBuf>,
    written: Mutex<Written>,
}

/// What the entries were last written from.
struct Written {
    config: ElectronConfig,
    /// Where each application directory was and when it last changed, as
    /// installing or removing an app changes it.
    found_in: Vec<Option<(PathBuf, SystemTime)>>,
}

impl ElectronEntries {
    /// Writes the entries into `out`, for the apps in this compositor's data
    /// directories, less `out` itself, whose programs are on its `PATH`, less
    /// `out/bin`.
    pub fn of_this_process(out: PathBuf, config: &ElectronConfig) -> ElectronEntries {
        let data_dirs: Vec<PathBuf> = data_dirs(&process_env)
            .into_iter()
            .filter(|dir| *dir != out)
            .collect();
        let scripts = out.join("bin");
        let path_dirs = the_path()
            .iter()
            .flat_map(std::env::split_paths)
            .filter(|dir| *dir != scripts)
            .collect();
        ElectronEntries::new(
            out,
            application_dirs(&data_dirs),
            home(BaseDir::Data, &process_env).map(|dir| dir.join("applications")),
            path_dirs,
            config,
        )
    }

    fn new(
        out: PathBuf,
        application_dirs: Vec<PathBuf>,
        data_home: Option<PathBuf>,
        path_dirs: Vec<PathBuf>,
        config: &ElectronConfig,
    ) -> ElectronEntries {
        let entries = ElectronEntries {
            written: Mutex::new(Written {
                config: config.clone(),
                found_in: changed_at(&application_dirs),
            }),
            out,
            application_dirs,
            data_home,
            path_dirs,
        };
        entries.write(config);
        entries
    }

    /// Writes them again for `config`.
    pub fn reconfigure(&self, config: &ElectronConfig) {
        let mut written = self.written.lock().unwrap();
        written.config = config.clone();
        written.found_in = changed_at(&self.application_dirs);
        self.write(config);
    }

    /// Writes them again if an app was installed or removed since.
    pub fn catch_up(&self) {
        let mut written = self.written.lock().unwrap();
        let found_in = changed_at(&self.application_dirs);
        if written.found_in != found_in {
            written.found_in = found_in;
            self.write(&written.config);
        }
    }

    /// Writes the entries of the apps that run on the engine under `config`,
    /// and the scripts for their programs, and removes every other.
    ///
    /// An app `config` lists that has no entry, whose entry is in the data
    /// home, or that gets no script, is logged as an error: starting it that
    /// way runs its own Electron. A program gets a script only if
    /// `domicile open --electron` takes it, so a script never takes the name
    /// of a launcher such as `env`.
    fn write(&self, config: &ElectronConfig) {
        let found = installed_electron_apps(
            &self.application_dirs,
            self.data_home.as_deref(),
            &self.path_dirs,
        );
        let listed = |id: &str| {
            config
                .apps
                .iter()
                .any(|app| app == id || format!("{app}.desktop") == id)
        };
        let is_electron = |program: &Path| {
            electron_app(&program.to_string_lossy(), &[], Path::new("/"), &[], None).is_ok()
        };
        match write_electron_entries(
            &on_the_engine(&found, config),
            &self.application_dirs,
            self.data_home.as_deref(),
            &self.path_dirs,
            &is_electron,
            &self.out,
        ) {
            Ok(written) => {
                if !written.written.is_empty() {
                    info!(apps = ?written.written, "these Electron apps start on the engine");
                }
                // An entry in a folder of its own, as `kde/a.desktop`, which
                // `config` doesn't list, is no mistake of the user's.
                for id in written.missing.into_iter().filter(|id| listed(id)) {
                    error!(
                        "electron.apps lists {id}, but no data directory has that desktop \
                         entry, so nothing runs it on the engine"
                    );
                }
                for (id, entry) in written.shadowed {
                    error!(
                        "electron.apps lists {id}, but {} comes before every other data \
                         directory, so starting {id} runs its own Electron. Remove it, or \
                         run `domicile open --electron {id}` from it",
                        entry.display()
                    );
                }
                for unshimmed in written.unshimmed {
                    let (id, program) = (unshimmed.id, unshimmed.program);
                    let why = match unshimmed.why {
                        Why::NoProgram => {
                            "its entry runs no program outside a terminal".to_string()
                        }
                        Why::NotOnThePath => format!("{program} is on no directory of PATH"),
                        Why::NotElectron => format!("{program} is not an Electron app"),
                        Why::Taken { by } => format!("{by}'s program has the same name"),
                    };
                    if listed(&id) {
                        error!(
                            "electron.apps lists {id}, but {why}, so nothing on PATH runs it \
                             on the engine by name"
                        );
                    } else {
                        // An app's second entry, as for its links, has the
                        // first's program.
                        debug!("{id} gets no script on PATH: {why}");
                    }
                }
            }
            Err(why) => error!(
                "cannot write the entries that run Electron apps on the engine in {}: {why}",
                self.out.display()
            ),
        }
    }
}

/// Where each of `dirs` is, past its links, and when it last changed; `None`
/// for one that isn't there. A new NixOS or Home Manager generation moves the
/// link, and every other package manager writes in the directory.
fn changed_at(dirs: &[PathBuf]) -> Vec<Option<(PathBuf, SystemTime)>> {
    dirs.iter()
        .map(|dir| {
            let at = fs::canonicalize(dir).ok()?;
            let changed = fs::metadata(&at).ok()?.modified().ok()?;
            Some((at, changed))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use std::os::unix::fs::PermissionsExt as _;

    use super::*;

    /// Installs the Electron app `name` under `root`, whose entry is
    /// `<name>.desktop`.
    fn install(root: &Path, name: &str) {
        let app = root.join("opt").join(name);
        fs::create_dir_all(app.join("resources/app")).unwrap();
        fs::write(
            app.join("resources/app/package.json"),
            format!(r#"{{ "name": "{name}", "main": "main.js" }}"#),
        )
        .unwrap();
        let program = app.join(name);
        fs::write(&program, "").unwrap();
        fs::set_permissions(&program, fs::Permissions::from_mode(0o755)).unwrap();
        fs::create_dir_all(root.join("share/applications")).unwrap();
        fs::write(
            root.join(format!("share/applications/{name}.desktop")),
            format!(
                "[Desktop Entry]\nType=Application\nName={name}\nExec={}\n",
                program.display()
            ),
        )
        .unwrap();
    }

    fn entries(root: &Path, config: &ElectronConfig) -> ElectronEntries {
        ElectronEntries::new(
            root.join("out"),
            vec![root.join("share/applications")],
            None,
            Vec::new(),
            config,
        )
    }

    fn is_written(root: &Path, name: &str) -> bool {
        let entry = root.join(format!("out/applications/{name}.desktop"));
        let script = root.join("out/bin").join(name);
        assert_eq!(entry.is_file(), script.is_file());
        entry.is_file()
    }

    #[test]
    fn every_installed_electron_app_is_written_with_no_config() {
        let root = tempfile::tempdir().unwrap();
        install(root.path(), "slack");

        entries(root.path(), &ElectronConfig::default());

        assert!(is_written(root.path(), "slack"));
    }

    #[test]
    fn an_exception_made_on_a_reload_removes_the_apps_entry() {
        let root = tempfile::tempdir().unwrap();
        install(root.path(), "slack");
        let entries = entries(root.path(), &ElectronConfig::default());

        entries.reconfigure(&ElectronConfig {
            except: vec!["slack.desktop".into()],
            ..ElectronConfig::default()
        });

        assert!(!is_written(root.path(), "slack"));
    }

    #[test]
    fn an_app_installed_since_is_written_on_catching_up() {
        let root = tempfile::tempdir().unwrap();
        install(root.path(), "slack");
        let entries = entries(root.path(), &ElectronConfig::default());
        install(root.path(), "element");
        assert!(!is_written(root.path(), "element"));

        entries.catch_up();

        assert!(is_written(root.path(), "element"));
    }
}
