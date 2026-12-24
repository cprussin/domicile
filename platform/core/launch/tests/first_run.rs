//! When a login opens setup.

use std::fs;
use std::path::{Path, PathBuf};

use domicile_launch::config_path::ConfigFile;
use domicile_launch::first_run::{opens_setup, Login};
use tempfile::TempDir;

/// A computer nobody has logged in to Domicile on.
struct Computer {
    home: TempDir,
}

impl Computer {
    fn new() -> Self {
        Self {
            home: tempfile::tempdir().expect("a directory"),
        }
    }

    fn pending(&self) -> PathBuf {
        self.home.path().join("state/domicile/setup-pending")
    }

    fn config(&self) -> PathBuf {
        self.home.path().join("domicile.json")
    }

    fn absent(&self) -> ConfigFile {
        ConfigFile::Absent(self.home.path().to_path_buf())
    }

    /// Whether logging in opens setup, on a desktop that has run before or
    /// not.
    fn login(&self, config: &ConfigFile, ran_before: bool) -> bool {
        self.login_on("drm", config, ran_before)
    }

    fn login_on(&self, platform: &str, config: &ConfigFile, ran_before: bool) -> bool {
        opens_setup(&Login {
            config,
            names_shell: false,
            platform,
            ran_before,
            pending: &self.pending(),
        })
        .expect("the state directory can be written")
    }
}

#[test]
fn a_first_login_opens_setup() {
    let computer = Computer::new();
    assert!(computer.login(&computer.absent(), false));
}

#[test]
fn setup_opens_at_each_login_until_it_is_finished() {
    let computer = Computer::new();
    computer.login(&computer.absent(), false);
    assert!(computer.login(&computer.absent(), true));

    fs::remove_file(computer.pending()).expect("setup was pending");
    assert!(!computer.login(&computer.absent(), true));
}

#[test]
fn a_config_setup_began_writing_does_not_end_it() {
    let computer = Computer::new();
    computer.login(&computer.absent(), false);
    fs::write(computer.config(), "{}").expect("a config");
    assert!(computer.login(&ConfigFile::Found(computer.config()), true));
}

#[test]
fn a_desktop_that_ran_before_setup_existed_is_not_new() {
    let computer = Computer::new();
    assert!(!computer.login(&computer.absent(), true));
    assert!(!computer.pending().exists());
}

#[test]
fn a_config_someone_wrote_is_set_up_already() {
    let computer = Computer::new();
    fs::write(computer.config(), "{}").expect("a config");
    for config in [
        ConfigFile::Found(computer.config()),
        ConfigFile::Named(computer.config()),
    ] {
        assert!(!computer.login(&config, false), "{config}");
    }
}

#[test]
fn a_config_setup_cannot_save_to_is_set_up_already() {
    let computer = Computer::new();
    computer.login(&computer.absent(), false);

    let module = ConfigFile::Found(PathBuf::from("/home/me/.config/domicile/domicile.ts"));
    assert!(!computer.login(&module, true));

    // As Home Manager's is, in the Nix store.
    fs::write(computer.config(), "{}").expect("a config");
    read_only(&computer.config());
    assert!(!computer.login(&ConfigFile::Found(computer.config()), true));
}

#[test]
fn a_desktop_that_is_not_a_login_never_opens_setup() {
    let computer = Computer::new();
    for platform in ["wayland", "headless"] {
        assert!(!computer.login_on(platform, &computer.absent(), false));
    }
    assert!(!computer.pending().exists());
}

#[test]
fn a_login_that_names_its_shell_is_set_up_already() {
    let computer = Computer::new();
    let opens = opens_setup(&Login {
        config: &computer.absent(),
        names_shell: true,
        platform: "drm",
        ran_before: false,
        pending: &computer.pending(),
    });
    assert!(!opens.expect("nothing is written"));
}

fn read_only(path: &Path) {
    let mut permissions = fs::metadata(path).expect("a file").permissions();
    permissions.set_readonly(true);
    fs::set_permissions(path, permissions).expect("its owner may");
}
