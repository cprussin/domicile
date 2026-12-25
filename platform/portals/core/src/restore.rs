//! RemoteDesktop restore tokens: a grant the user made once, handed back
//! without a dialog.
//!
//! `persist_mode` 1 keeps a grant while the compositor runs; 2 keeps it in
//! `$XDG_STATE_HOME/domicile/remote-desktop.json` until the user deletes it.
//! Each token restores once, and the restored session gets a new one.

use std::collections::HashMap;
use std::io;
use std::path::{Path, PathBuf};

use domicile_protocol::Devices;
use domicile_xdg::whole_file;
use serde_json::{json, Map, Value};

/// What a token restores.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Grant {
    pub app_id: String,
    pub devices: Devices,
    pub clipboard: bool,
    /// What the user was asked for, granted or not.
    pub asked: Asked,
}

/// What an application asks for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Asked {
    pub devices: Devices,
    pub clipboard: bool,
}

impl Asked {
    /// Whether `other` asks for nothing this does not.
    pub fn covers(&self, other: &Asked) -> bool {
        (self.devices.keyboard || !other.devices.keyboard)
            && (self.devices.pointer || !other.devices.pointer)
            && (self.devices.touchscreen || !other.devices.touchscreen)
            && (self.clipboard || !other.clipboard)
    }
}

/// The kept grants, by token.
pub struct Tokens {
    path: Option<PathBuf>,
    transient: HashMap<String, Grant>,
    saved: HashMap<String, Grant>,
}

/// Where grants kept until revoked live, in Domicile's state directory
/// (`domicile_xdg::base_dirs::domicile_state`). `None` without one, and then
/// they last as long as the compositor.
pub fn path(domicile_state: Option<PathBuf>) -> Option<PathBuf> {
    domicile_state.map(|state| state.join("remote-desktop.json"))
}

impl Tokens {
    /// The grants saved at `path`. A file that cannot be read is logged and
    /// read as none, so the user is asked again. One the disk failed to give
    /// is left alone too: it may read well next time.
    pub fn load(path: Option<PathBuf>) -> Tokens {
        let (path, saved) = path.map(read).unwrap_or_default();
        Tokens {
            path,
            transient: HashMap::new(),
            saved,
        }
    }

    /// Keep `grant` for `persist_mode`, and return its token. `None` for mode
    /// 0, which keeps nothing.
    pub fn keep(&mut self, grant: Grant, persist_mode: u32) -> Option<String> {
        let token = token();
        match persist_mode {
            0 => None,
            1 => {
                self.transient.insert(token.clone(), grant);
                Some(token)
            }
            _ => {
                self.saved.insert(token.clone(), grant);
                self.save();
                Some(token)
            }
        }
    }

    /// The grant `token` restores for `app_id`, once.
    pub fn take(&mut self, app_id: &str, token: &str) -> Option<Grant> {
        let ours = |grant: &Grant| grant.app_id == app_id;
        if self.transient.get(token).is_some_and(ours) {
            self.transient.remove(token)
        } else if self.saved.get(token).is_some_and(ours) {
            let taken = self.saved.remove(token);
            self.save();
            taken
        } else {
            None
        }
    }

    /// Write the saved grants. A failure is logged: the grants still last
    /// while the compositor runs.
    fn save(&self) {
        if let Some(path) = &self.path {
            if let Err(why) = write(path, &self.saved) {
                tracing::error!(%why, path = %path.display(), "could not save remote desktop grants");
            }
        }
    }
}

/// The grants at `path`, and where to save them: nowhere once the disk failed
/// to give them.
fn read(path: PathBuf) -> (Option<PathBuf>, HashMap<String, Grant>) {
    let bytes = match whole_file::read(&path) {
        Ok(None) => return (Some(path), HashMap::new()),
        Ok(Some(bytes)) => bytes,
        Err(why) => {
            tracing::error!(%why, path = %path.display(), "remote desktop grants unreadable; asking again, and new ones last only until the desktop restarts");
            return (None, HashMap::new());
        }
    };
    let grants = match serde_json::from_slice::<Map<String, Value>>(&bytes) {
        Ok(kept) => kept
            .into_iter()
            .filter_map(|(token, grant)| parsed_grant(grant).map(|grant| (token, grant)))
            .collect(),
        Err(why) => {
            tracing::error!(%why, path = %path.display(), "remote desktop grants unreadable; asking again");
            HashMap::new()
        }
    };
    (Some(path), grants)
}

/// A grant saved without what was asked for reads as granted whole.
fn parsed_grant(value: Value) -> Option<Grant> {
    let devices = |value: &Value| serde_json::from_value(value.clone()).ok();
    let granted = Asked {
        devices: devices(value.get("devices")?)?,
        clipboard: value.get("clipboard")?.as_bool()?,
    };
    let asked = match value.get("asked") {
        Some(asked) => Asked {
            devices: devices(asked.get("devices")?)?,
            clipboard: asked.get("clipboard")?.as_bool()?,
        },
        None => granted,
    };
    Some(Grant {
        app_id: value.get("app_id")?.as_str()?.to_owned(),
        devices: granted.devices,
        clipboard: granted.clipboard,
        asked,
    })
}

fn write(path: &Path, saved: &HashMap<String, Grant>) -> io::Result<()> {
    let kept: Map<String, Value> = saved
        .iter()
        .map(|(token, grant)| {
            (
                token.clone(),
                json!({
                    "app_id": grant.app_id,
                    "devices": grant.devices,
                    "clipboard": grant.clipboard,
                    "asked": {
                        "devices": grant.asked.devices,
                        "clipboard": grant.asked.clipboard,
                    },
                }),
            )
        })
        .collect();
    whole_file::write(path, &serde_json::to_vec(&kept)?)
}

/// 128 random bits, as hex.
fn token() -> String {
    let mut bytes = [0u8; 16];
    // SAFETY: `getrandom` writes at most `bytes.len()` bytes into `bytes`,
    // which it borrows only for the call.
    let filled = unsafe { libc::getrandom(bytes.as_mut_ptr().cast(), bytes.len(), 0) };
    assert_eq!(
        filled, 16,
        "the kernel gives 16 random bytes without blocking"
    );
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use domicile_protocol::Devices;
    use std::fs;

    fn grant(app_id: &str) -> Grant {
        Grant {
            app_id: app_id.into(),
            devices: Devices {
                keyboard: true,
                pointer: true,
                touchscreen: false,
            },
            clipboard: true,
            asked: Asked {
                devices: Devices {
                    keyboard: true,
                    pointer: true,
                    touchscreen: true,
                },
                clipboard: true,
            },
        }
    }

    #[test]
    fn a_kept_grant_restores_once_for_its_own_application() {
        let mut tokens = Tokens::load(None);
        let token = tokens.keep(grant("org.example.App"), 1).expect("kept");

        assert_eq!(tokens.take("org.example.Other", &token), None);
        assert_eq!(
            tokens.take("org.example.App", &token),
            Some(grant("org.example.App"))
        );
        assert_eq!(tokens.take("org.example.App", &token), None, "once");
    }

    #[test]
    fn a_grant_not_to_persist_gets_no_token() {
        assert_eq!(Tokens::load(None).keep(grant("org.example.App"), 0), None);
    }

    #[test]
    fn a_grant_kept_until_revoked_outlives_the_compositor() {
        let state = tempfile::tempdir().expect("a directory");
        let path = state.path().join("domicile/remote-desktop.json");
        let token = Tokens::load(Some(path.clone()))
            .keep(grant("org.example.App"), 2)
            .expect("kept");
        let transient = Tokens::load(Some(path.clone()))
            .keep(grant("org.example.App"), 1)
            .expect("kept");

        let mut restarted = Tokens::load(Some(path.clone()));
        assert_eq!(restarted.take("org.example.App", &transient), None);
        assert_eq!(
            restarted.take("org.example.App", &token),
            Some(grant("org.example.App"))
        );
        assert_eq!(
            Tokens::load(Some(path)).take("org.example.App", &token),
            None,
            "taking it rewrote the file"
        );
    }

    #[test]
    fn a_grant_saved_without_what_was_asked_for_was_granted_whole() {
        let state = tempfile::tempdir().expect("a directory");
        let path = state.path().join("remote-desktop.json");
        fs::write(
            &path,
            r#"{"t": {"app_id": "org.example.App", "clipboard": false,
                "devices": {"keyboard": true, "pointer": false, "touchscreen": false}}}"#,
        )
        .expect("written");

        let grant = Tokens::load(Some(path))
            .take("org.example.App", "t")
            .expect("kept");

        assert_eq!(
            grant.asked,
            Asked {
                devices: grant.devices,
                clipboard: false,
            }
        );
    }

    #[test]
    fn a_file_the_disk_fails_to_give_is_not_written_over() {
        let state = tempfile::tempdir().expect("a directory");
        let path = state.path().join("remote-desktop.json");
        // Reading a directory fails, as reading a file on a bad disk does.
        fs::create_dir(&path).expect("made");
        let mut tokens = Tokens::load(Some(path.clone()));
        fs::remove_dir(&path).expect("removed");
        fs::write(&path, "readable again").expect("written");

        let token = tokens.keep(grant("org.example.App"), 2).expect("kept");

        assert_eq!(fs::read(&path).expect("read"), b"readable again");
        assert!(tokens.take("org.example.App", &token).is_some());
    }

    #[test]
    fn the_file_lives_under_the_state_directory() {
        assert_eq!(
            path(Some("/state/domicile".into())),
            Some(PathBuf::from("/state/domicile/remote-desktop.json"))
        );
        assert_eq!(path(None), None);
    }
}
