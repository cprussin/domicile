//! Applications showing a file in its folder, over `org.freedesktop.FileManager1`.

mod running;

use std::os::unix::fs::PermissionsExt as _;
use std::path::Path;

use crate::running::bus::Bus;
use crate::running::Compositor;

const ONE_DISPLAY: &str = r#"
{ "output": { "displays": [{ "name": "left", "size": [1920, 1080] }] } }
"#;

const NAME: &str = "org.freedesktop.FileManager1";

/// Taken after the file manager's would be.
const PORTAL: &str = "org.freedesktop.impl.portal.desktop.domicile";

/// A desk on `bus` that opens folders with `opens_folders`, a desktop file
/// id. `dir` holds its applications, and its `domicile`, which writes what it
/// is asked to `dir/asked`.
fn desk(bus: &Bus, dir: &Path, opens_folders: &str) -> Compositor {
    let applications = dir.join("applications");
    std::fs::create_dir_all(&applications).expect("the applications directory");
    std::fs::write(
        applications.join(opens_folders),
        "[Desktop Entry]\nType=Application\nName=Folders\nExec=folders %f\nMimeType=inode/directory;\n",
    )
    .expect("the entry is written");
    let domicile = dir.join("domicile");
    std::fs::write(
        &domicile,
        format!(
            "#!/bin/sh\nprintf '%s\\n' \"$*\" > {0}/new && mv {0}/new {0}/asked\n",
            dir.display()
        ),
    )
    .expect("the program is written");
    std::fs::set_permissions(&domicile, std::fs::Permissions::from_mode(0o755))
        .expect("the program is executable");
    let path = std::env::var("PATH").expect("a PATH");
    Compositor::started_with_env(
        ONE_DISPLAY,
        None,
        &[
            ("DBUS_SESSION_BUS_ADDRESS", &bus.address),
            ("PATH", &format!("{}:{path}", dir.display())),
            ("XDG_CONFIG_HOME", &dir.display().to_string()),
            ("XDG_DATA_DIRS", &dir.display().to_string()),
            ("XDG_DATA_HOME", &dir.join("home").display().to_string()),
        ],
    )
}

#[test]
fn an_application_shows_a_file_in_its_folder() {
    let bus = Bus::started();
    let dir = tempfile::tempdir().expect("a directory");
    let compositor = desk(&bus, dir.path(), "domicile-open-folder.desktop");

    zbus::block_on(bus.client_once(NAME).call_method(
        Some(NAME),
        "/org/freedesktop/FileManager1",
        Some(NAME),
        "ShowItems",
        &(["file:///home/me/a%20b.zip"].as_slice(), ""),
    ))
    .expect("the desk answers");

    assert_eq!(
        compositor.await_file(&dir.path().join("asked")),
        "open --in-folder file:///home/me/a%20b.zip\n"
    );
}

/// The user's own file manager answers instead, started by the bus.
#[test]
fn a_desk_with_another_app_for_folders_leaves_it_the_name() {
    let bus = Bus::started();
    let dir = tempfile::tempdir().expect("a directory");
    let _compositor = desk(&bus, dir.path(), "org.gnome.Nautilus.desktop");

    let client = bus.client_once(PORTAL);
    // Longer than the thread that would take it needs.
    std::thread::sleep(std::time::Duration::from_millis(500));

    let proxy = zbus::block_on(zbus::fdo::DBusProxy::new(&client)).expect("the bus");
    assert!(!zbus::block_on(proxy.name_has_owner(NAME.try_into().expect("a name"))).unwrap());
}
