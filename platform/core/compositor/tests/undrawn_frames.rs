//! A frame asked for by a commit that draws nothing is answered at the next
//! refresh.
//!
//! A client may wait for a frame without drawing one. Answered at once, it
//! asks again at once, and it and the compositor each take a whole core.

mod raw;
mod running;

use std::time::{Duration, Instant};

use domicile_protocol::{ChromeMessage, HostMessage};
use wayland_client::protocol::wl_surface::WlSurface;
use wayland_client::Proxy as _;

use crate::raw::Raw;
use crate::running::Compositor;

const ONE_DISPLAY: &str = r#"
{ "output": { "displays": [{ "name": "left", "size": [1920, 1080] }] } }
"#;

/// Display refreshes to wait through. No config display reports a rate, so
/// each lasts a 60th of a second.
const REFRESHES: u32 = 30;

/// The least time [`REFRESHES`] take. The first may be under way.
fn at_least() -> Duration {
    Duration::from_secs(1) * (REFRESHES - 1) / 60
}

/// How long `surface` takes to be answered [`REFRESHES`] frames, asking for
/// the next as each is answered, and drawing none.
fn undrawn_frames(client: &mut Raw, surface: &WlSurface) -> Duration {
    let before = client.heard("frame done");
    let started = Instant::now();
    for frame in 1..=REFRESHES as usize {
        client.ask_for_a_frame(surface);
        surface.commit();
        client.waits_for("frame done", before + frame);
    }
    started.elapsed()
}

#[test]
fn a_window_waiting_for_frames_it_does_not_draw_hears_one_a_refresh() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut client = Raw::connected(&compositor);
    let window = client.drawn_window((64, 64));

    let took = undrawn_frames(&mut client, &window.surface);

    assert!(
        took >= at_least(),
        "{REFRESHES} frames were answered in {took:?}"
    );
}

#[test]
fn a_cursor_waiting_for_frames_it_does_not_draw_hears_one_a_refresh() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut client = Raw::connected(&compositor);
    let window = client.drawn_window((64, 64));
    client.flush();
    let appeared = chrome
        .wait_for(|message| matches!(message, HostMessage::AppAppeared { .. }))
        .expect("the window is announced");
    let HostMessage::AppAppeared { app_id, .. } = appeared else {
        unreachable!("the wait matched on this variant")
    };
    chrome
        .say(&ChromeMessage::PointerMotion {
            app_id,
            x: 5.0,
            y: 6.0,
            moved: true,
        })
        .expect("the chrome can move the pointer");
    client.waits_for(
        &format!("pointer entered {} at 5, 6", window.surface.id()),
        1,
    );
    let cursor = client.cursor();

    let took = undrawn_frames(&mut client, &cursor);

    assert!(
        took >= at_least(),
        "{REFRESHES} frames were answered in {took:?}"
    );
}
