//! The desktop types on the keyboard the computer was set up with, where the
//! config sets no layout.
//!
//! A private `dbus-daemon` stands in for the system bus and the test for
//! systemd-localed.

mod running;

use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Mutex;

use domicile_protocol::{ChromeMessage, HostMessage};
use zbus::Connection;

use crate::running::bus::Bus;
use crate::running::Compositor;

const NO_KEYBOARD: &str = r#"
{ "output": { "displays": [{ "name": "left", "size": [1920, 1080] }] } }
"#;

#[test]
fn a_config_with_no_keyboard_types_on_the_computers() {
    let bus = Bus::started();
    let (_localed, answer) = localed_on(&bus);
    answer.send(()).expect("localed is up");
    let compositor = Compositor::started_on_a_system_bus(NO_KEYBOARD, &bus.address);

    hear_german(&compositor, &mut compositor.chrome());
}

/// A desktop that starts locked, as after a crash, asks for the passphrase
/// before localed has answered.
#[test]
fn a_locked_desk_takes_it_up_too() {
    let bus = Bus::started();
    let (_localed, answer) = localed_on(&bus);
    let compositor = Compositor::started_on_a_system_bus(NO_KEYBOARD, &bus.address);
    let mut chrome = compositor.chrome();
    chrome
        .say(&ChromeMessage::Lock)
        .expect("the chrome socket takes a lock");
    chrome
        .wait_for(|message| matches!(message, HostMessage::Locked { locked: true }))
        .expect("the desk locks");

    answer.send(()).expect("localed is up");

    hear_german(&compositor, &mut chrome);
}

/// Waits for the browser to be told a German keymap.
fn hear_german(compositor: &Compositor, chrome: &mut test_chrome::Chrome) {
    chrome
        .wait_for(|message| {
            matches!(message, HostMessage::Keymap { keymap } if keymap.contains("\"German\""))
        })
        .unwrap_or_else(|why| {
            panic!(
                "the desktop did not type in German: {why}\nthe compositor said:\n{}",
                compositor.complaint()
            )
        });
}

/// A systemd-localed on `bus`, on a computer set up in German. It answers
/// once something is sent.
fn localed_on(bus: &Bus) -> (Connection, Sender<()>) {
    let (answer, answers) = channel();
    let connection = zbus::block_on(
        zbus::connection::Builder::address(bus.address.as_str())
            .name("org.freedesktop.locale1")
            .serve_at(
                "/org/freedesktop/locale1",
                Localed {
                    answers: Mutex::new(answers),
                },
            )
            .build(),
    )
    .expect("localed is on the bus");
    (connection, answer)
}

struct Localed {
    answers: Mutex<Receiver<()>>,
}

#[zbus::interface(name = "org.freedesktop.locale1")]
impl Localed {
    #[zbus(property, name = "X11Layout")]
    fn layout(&self) -> &str {
        self.answers
            .lock()
            .expect("nothing panics holding it")
            .recv()
            .expect("the test says when");
        "de"
    }
    #[zbus(property, name = "X11Variant")]
    fn variant(&self) -> &str {
        ""
    }
    #[zbus(property, name = "X11Model")]
    fn model(&self) -> &str {
        "pc105"
    }
    #[zbus(property, name = "X11Options")]
    fn options(&self) -> &str {
        ""
    }
}
