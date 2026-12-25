//! An app that connects while the compositor can open no more files waits, and
//! is served once it can.

mod running;

use std::os::unix::net::UnixStream;

use wayland_client::globals::{registry_queue_init, GlobalListContents};
use wayland_client::protocol::wl_registry::{self, WlRegistry};
use wayland_client::{Connection, Dispatch, QueueHandle};

use crate::running::Compositor;

const ONE_DISPLAY: &str = r#"
{ "output": { "displays": [{ "name": "left", "size": [1920, 1080] }] } }
"#;

#[test]
fn an_app_that_finds_no_file_free_is_served_once_one_is() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    // Fewer than it has open.
    let allowed = compositor.limit_open_files(3);

    let connected =
        UnixStream::connect(compositor.wayland_socket()).expect("the listener queues it");
    compositor.wait_for_log("could not accept an app");
    compositor.limit_open_files(allowed);

    let app = Connection::from_socket(connected).expect("a Wayland connection");
    registry_queue_init::<App>(&app).expect("the compositor serves it");
}

struct App;

impl Dispatch<WlRegistry, GlobalListContents> for App {
    fn event(
        _: &mut Self,
        _: &WlRegistry,
        _: wl_registry::Event,
        _: &GlobalListContents,
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
    }
}
