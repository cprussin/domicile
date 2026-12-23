//! The environment of a desktop that is tried where the user can't see it.
//!
//! In a file of its own since the security gate counts it as able to start any
//! program: it sets `PATH`, to what it is already.

use std::ffi::OsString;
use std::path::Path;
use std::process::Command;

/// Gives `domicile`, not yet run, a desk with no screen and nothing of the
/// user's session, in `home`. `socket` is of the hidden desk to talk to, if it
/// is up.
pub fn hidden(
    mut domicile: Command,
    home: &Path,
    cache: &Path,
    engine_args: &str,
    socket: Option<&str>,
) -> Command {
    let no_bus = OsString::from(format!("unix:path={}", home.join("no-bus").display()));
    domicile
        .env_clear()
        .envs([
            ("PATH", std::env::var_os("PATH").unwrap_or_default()),
            ("HOME", home.into()),
            ("XDG_RUNTIME_DIR", home.join("run").into()),
            ("XDG_DATA_DIRS", home.join("data").into()),
            ("XDG_CACHE_HOME", cache.into()),
            ("DBUS_SESSION_BUS_ADDRESS", no_bus.clone()),
            ("DBUS_SYSTEM_BUS_ADDRESS", no_bus),
            ("OZONE", "headless".into()),
            ("DOMICILE_ENGINE_ARGS", engine_args.into()),
        ])
        .envs(socket.map(|socket| ("DOMICILE_SOCK", socket)))
        .current_dir(home);
    domicile
}
