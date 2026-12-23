//! What the desktop serves on the session bus comes back after the bus does.
//! A private `dbus-daemon` stands in for the session bus.

mod running;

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
