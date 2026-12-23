//! Windows drawn in shared memory.

mod raw;
mod running;

use crate::raw::Raw;
use crate::running::Compositor;

const ONE_DISPLAY: &str = r#"
{ "output": { "displays": [{ "name": "left", "size": [1920, 1080] }] } }
"#;

/// `wl_shm.error.invalid_fd`.
const INVALID_FD: u32 = 2;

/// A pool resized to nothing disconnects its client, and the others go on.
#[test]
fn a_pool_resized_to_nothing_disconnects_only_its_client() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut other = Raw::connected(&compositor);
    let mut client = Raw::connected(&compositor);

    client.pool(4096).resize(0);

    assert!(client.try_roundtrip().is_err());
    assert_eq!(client.protocol_error(), Some(INVALID_FD));
    other.roundtrip();
}

/// A client that draws faster than the compositor copies has only its newest
/// frame shown. The others come back unread, so it needs no more memory.
#[test]
fn only_the_newest_of_the_frames_waiting_is_shown() {
    let compositor = traced();
    let mut client = Raw::connected(&compositor);
    let window = client.drawn_window((64, 64));
    client.waits_for("buffer released", 1);
    // The release can arrive before the log is read.
    compositor.wait_for_log("buffer=Some((64, 64))");
    let before = shown(&compositor);

    compositor.paused(|| {
        for height in 65..=84 {
            client.ask_for_a_frame(&window.surface);
            client.draw(&window.surface, (64, height));
        }
        client.flush();
    });

    client.waits_for("buffer released", 21);
    client.waits_for("frame done", 20);
    compositor.wait_for_log("buffer=Some((64, 84))");
    assert_eq!(shown(&compositor), before + 1);
}

/// The same for a window with a subsurface that draws nothing, which mpv
/// commits with each frame.
#[test]
fn an_empty_subsurface_does_not_show_every_frame() {
    let compositor = traced();
    let mut client = Raw::connected(&compositor);
    let window = client.drawn_window((64, 64));
    let empty = client.subsurface(&window.surface, (0, 0));
    client.waits_for("buffer released", 1);
    // The release can arrive before the log is read.
    compositor.wait_for_log("buffer=Some((64, 64))");
    let before = shown(&compositor);

    compositor.paused(|| {
        for height in 65..=84 {
            empty.commit();
            client.draw(&window.surface, (64, height));
        }
        client.flush();
    });

    client.waits_for("buffer released", 21);
    compositor.wait_for_log("buffer=Some((64, 84))");
    assert_eq!(shown(&compositor), before + 1);
}

/// A frame still waiting when its window hides goes with it.
#[test]
fn a_window_hides_over_a_waiting_frame() {
    let compositor = traced();
    let mut client = Raw::connected(&compositor);
    let window = client.drawn_window((64, 64));
    client.waits_for("buffer released", 1);

    compositor.paused(|| {
        client.draw(&window.surface, (64, 65));
        client.hide(&window);
        client.flush();
    });
    client.waits_for("buffer released", 2);

    compositor.wait_for_log("unmapped=true");
}

/// A client may destroy a buffer it has just committed.
#[test]
fn a_frame_whose_buffer_is_already_destroyed_is_shown() {
    let compositor = traced();
    let mut client = Raw::connected(&compositor);
    let window = client.drawn_window((64, 64));

    compositor.paused(|| {
        client.draw(&window.surface, (64, 65)).destroy();
        client.flush();
    });
    client.roundtrip();

    compositor.wait_for_log("buffer=Some((64, 65))");
}

/// A compositor that logs each commit it applies.
fn traced() -> Compositor {
    Compositor::started_with_env(
        ONE_DISPLAY,
        None,
        &[("RUST_LOG", "info,domicile_compositor=trace")],
    )
}

/// How many shared-memory frames the compositor has shown.
fn shown(compositor: &Compositor) -> usize {
    compositor
        .complaint()
        .matches("attached=Some(\"shm\")")
        .count()
}
