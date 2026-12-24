//! The keyboard the computer was set up with, read from systemd-localed.

use std::os::unix::net::UnixStream;

use domicile_config::SystemKeyboard;
use domicile_host::system_keyboard::keyboard_on;
use zbus::connection::Builder;
use zbus::Connection;

/// The test's systemd-localed.
struct Localed {
    layout: &'static str,
    variant: &'static str,
    model: &'static str,
    options: &'static str,
}

#[zbus::interface(name = "org.freedesktop.locale1")]
impl Localed {
    #[zbus(property, name = "X11Layout")]
    fn layout(&self) -> &str {
        self.layout
    }
    #[zbus(property, name = "X11Variant")]
    fn variant(&self) -> &str {
        self.variant
    }
    #[zbus(property, name = "X11Model")]
    fn model(&self) -> &str {
        self.model
    }
    #[zbus(property, name = "X11Options")]
    fn options(&self) -> &str {
        self.options
    }
}

/// Some other service.
struct Another;

#[zbus::interface(name = "org.freedesktop.another")]
impl Another {}

/// What is read from `localed`, or from a bus without one, which refuses the
/// call as a bus does for a service it can't start.
fn read(localed: Option<Localed>) -> zbus::Result<Option<SystemKeyboard>> {
    let (ours, theirs) = UnixStream::pair().expect("a socket pair");
    let serving = std::thread::spawn(move || -> zbus::Result<Connection> {
        let service = Builder::unix_stream(theirs)
            .server(zbus::Guid::generate())
            .p2p();
        let service = match localed {
            Some(localed) => service.serve_at("/org/freedesktop/locale1", localed),
            None => service.serve_at("/org/freedesktop/another", Another),
        };
        zbus::block_on(service.build())
    });
    let bus = zbus::block_on(Builder::unix_stream(ours).p2p().build())?;
    let _serving = serving.join().expect("the service starts")?;
    keyboard_on(&bus)
}

#[test]
fn it_is_the_layout_localed_keeps() {
    let localed = Localed {
        layout: "de",
        variant: "nodeadkeys",
        model: "pc105",
        options: "compose:ralt,caps:escape",
    };
    assert_eq!(
        read(Some(localed)).expect("localed answers"),
        Some(SystemKeyboard {
            xkb_layout: "de".into(),
            xkb_variant: "nodeadkeys".into(),
            xkb_model: "pc105".into(),
            xkb_options: vec!["compose:ralt".into(), "caps:escape".into()],
        })
    );
}

#[test]
fn a_computer_that_never_had_one_set_has_none() {
    let localed = Localed {
        layout: "",
        variant: "",
        model: "",
        options: "",
    };
    assert_eq!(read(Some(localed)).expect("localed answers"), None);
}

#[test]
fn a_computer_without_localed_is_an_error() {
    assert!(read(None).is_err());
}
