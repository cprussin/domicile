//! What the desktop serves on the session bus comes back after the bus does.
//! A private `dbus-daemon` stands in for the session bus.

mod running;

use std::time::{Duration, Instant};

use zbus::OwnedVariant;

use crate::running::bus::Bus;
use crate::running::Compositor;

const ONE_DISPLAY: &str = r#"
{ "output": { "displays": [{ "name": "left", "size": [1920, 1080] }] } }
"#;

/// A name of each service: notifications, the tray, the screen saver and the
/// portals.
const NAMES: [&str; 4] = [
    "org.freedesktop.Notifications",
    "org.kde.StatusNotifierWatcher",
    "org.freedesktop.ScreenSaver",
    "org.freedesktop.impl.portal.desktop.domicile",
];

fn every_name_is_taken_on(bus: &Bus) {
    for name in NAMES {
        drop(bus.client_once(name));
    }
}

#[test]
fn every_service_returns_with_a_session_bus_that_restarts() {
    let mut bus = Bus::started();
    let _compositor = Compositor::started_on_a_bus(ONE_DISPLAY, &bus.address);
    every_name_is_taken_on(&bus);

    bus.stop();
    bus.start_again();

    every_name_is_taken_on(&bus);
}

#[test]
fn every_service_joins_a_session_bus_that_starts_after_the_desk() {
    let mut bus = Bus::started();
    bus.stop();
    let _compositor = Compositor::started_on_a_bus(ONE_DISPLAY, &bus.address);

    bus.start_again();

    every_name_is_taken_on(&bus);
}

#[test]
fn a_shell_theme_set_since_the_start_outlives_the_session_bus() {
    const THEME: &str = r##"{"colors":{"accent":"#ff0000"}}"##;
    let mut bus = Bus::started();
    let compositor = Compositor::started_on_a_bus(ONE_DISPLAY, &bus.address);
    assert_eq!(theme_overrides(&bus), "{}");

    compositor.reconfigure(&format!(
        r#"{{ "output": {{ "displays": [{{ "name": "left", "size": [1920, 1080] }}] }},
              "shell_options": {{ "theme": {THEME} }} }}"#
    ));
    let until = Instant::now() + Duration::from_secs(20);
    while theme_overrides(&bus) != THEME {
        assert!(Instant::now() < until, "the new theme is never served");
        std::thread::sleep(Duration::from_millis(20));
    }
    bus.stop();
    bus.start_again();

    assert_eq!(theme_overrides(&bus), THEME);
}

/// The shell's token overrides, as Domicile's apps read them.
fn theme_overrides(bus: &Bus) -> String {
    const PORTAL: &str = "org.freedesktop.impl.portal.desktop.domicile";
    let reply = zbus::block_on(bus.client_once(PORTAL).call_method(
        Some(PORTAL),
        "/org/freedesktop/portal/desktop",
        Some("org.freedesktop.impl.portal.Settings"),
        "ReadOne",
        &("com.domicile_desktop.appearance", "theme-overrides"),
    ))
    .expect("the portal answers");
    let value: OwnedVariant = reply.body().deserialize().expect("a value");
    String::try_from(value).expect("a string")
}
