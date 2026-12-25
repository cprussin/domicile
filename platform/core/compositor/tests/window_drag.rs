//! A native window's drag, dropped on another.

mod running;

use domicile_protocol::touch::Touch;
use domicile_protocol::{ChromeMessage, HostMessage};

use crate::running::{Client, Compositor};

const ONE_DISPLAY: &str = r#"
{ "output": { "displays": [{ "name": "left", "size": [1920, 1080] }] } }
"#;

const TEXT: &str = "text/plain;charset=utf-8";
const BTN_LEFT: u32 = 0x110;

#[test]
fn a_window_drags_what_was_pressed_in_it_to_another() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut from = compositor.client_with("from", &["--drag-out", "a word"]);
    let from_app = appeared(&mut chrome);
    let mut to = compositor.client_with("to", &["--take-drag", TEXT]);
    let to_app = appeared(&mut chrome);

    press(&mut chrome, &from_app);
    traces(&mut from, "drag out handled");
    point(&mut chrome, &to_app);
    traces(&mut to, "drag entered: a word");
    release(&mut chrome, &to_app);
    traces(&mut to, "drag dropped");
}

/// The page captures the pointer for the window that was pressed, so it names
/// that one until the release, with points past its edge.
#[test]
fn a_drag_the_page_keeps_on_the_pressed_window_reaches_another() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut from = compositor.client_with("from", &["--drag-out", "a word"]);
    let from_app = appeared(&mut chrome);
    let mut to = compositor.client_with("to", &["--take-drag", TEXT]);
    let to_app = appeared(&mut chrome);
    let _behind = compositor.client("behind another tab");
    let behind_app = appeared(&mut chrome);
    // Clients draw 320x240, so `to` is shown at twice its size.
    place(&mut chrome, &from_app, [0.0, 0.0], [320.0, 240.0]);
    place(&mut chrome, &to_app, [400.0, 0.0], [640.0, 480.0]);
    place(&mut chrome, &behind_app, [400.0, 0.0], [320.0, 240.0]);
    place(&mut chrome, &behind_app, [0.0, 0.0], [0.0, 0.0]);

    press(&mut chrome, &from_app);
    traces(&mut from, "drag out handled");
    point_at(&mut chrome, &from_app, (480.0, 40.0));
    traces(&mut to, "drag entered: a word");
    traces(&mut to, ", 40, 20)");
    release(&mut chrome, &from_app);
    traces(&mut to, "drag dropped");

    // With the drag over, the pointer is on the window the page names.
    point_at(&mut chrome, &from_app, (480.0, 40.0));
    traces(&mut from, ", 480, 40)");
}

#[test]
fn a_drag_released_off_every_window_drops_nothing() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut from = compositor.client_with("from", &["--drag-out", "a word"]);
    let from_app = appeared(&mut chrome);
    let mut to = compositor.client_with("to", &["--take-drag", TEXT]);
    let to_app = appeared(&mut chrome);
    place(&mut chrome, &from_app, [0.0, 0.0], [320.0, 240.0]);
    place(&mut chrome, &to_app, [400.0, 0.0], [320.0, 240.0]);

    press(&mut chrome, &from_app);
    traces(&mut from, "drag out handled");
    point_at(&mut chrome, &from_app, (480.0, 40.0));
    traces(&mut to, "drag entered: a word");
    point_at(&mut chrome, &from_app, (360.0, 40.0));
    traces(&mut to, "drag left");
    release(&mut chrome, &from_app);

    // The pointer entering the window shows the release was handled.
    point(&mut chrome, &to_app);
    traces(&mut to, ", 10, 10)");
    assert!(!to.trace().contains("drag dropped"), "{}", to.trace());
}

/// Locking ends the drag, and the window under it gets nothing.
#[test]
fn a_drag_over_a_window_when_the_desk_locks_drops_nothing() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut from = compositor.client_with("from", &["--drag-out", "a word"]);
    let from_app = appeared(&mut chrome);
    let mut to = compositor.client_with("to", &["--take-drag", TEXT]);
    let to_app = appeared(&mut chrome);
    press(&mut chrome, &from_app);
    traces(&mut from, "drag out handled");
    point(&mut chrome, &to_app);
    traces(&mut to, "drag entered: a word");

    chrome
        .say(&ChromeMessage::Lock)
        .expect("the chrome can lock");

    traces(&mut to, "drag left");
    assert!(
        !to.trace().contains("drag dropped"),
        "the drag dropped as the desk locked:\n{}",
        to.trace()
    );
}

/// The window under a drag wasn't pressed, so it can't put its own drag in
/// its place.
#[test]
fn a_window_under_anothers_drag_cannot_take_it_over() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut from = compositor.client_with("from", &["--drag-out", "a word"]);
    let from_app = appeared(&mut chrome);
    let mut over = compositor.client_with(
        "over",
        &["--drag-out", "its own", "--drag-out-when-entered"],
    );
    let over_app = appeared(&mut chrome);
    let mut to = compositor.client_with("to", &["--take-drag", TEXT]);
    let to_app = appeared(&mut chrome);

    press(&mut chrome, &from_app);
    traces(&mut from, "drag out handled");
    point(&mut chrome, &over_app);
    traces(&mut over, "drag out handled");
    point(&mut chrome, &to_app);
    traces(&mut to, "drag entered: a word");
}

#[test]
fn a_window_drags_what_was_touched_in_it() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut client = compositor.client_with("app", &["--drag-out", "a word"]);
    let app = appeared(&mut chrome);

    touch(&mut chrome, &app, DOWN);
    traces(&mut client, "drag out handled");
    touch(&mut chrome, &app, MOVED);
    traces(&mut client, "drag_enter(");
}

/// A canceled touch is no release, so the window under the drag gets nothing.
#[test]
fn a_drag_whose_touch_is_canceled_drops_nothing() {
    a_canceled_touch_drops_nothing(&["--drag-out", "a word", "--take-drag", TEXT]);
}

/// The same finger, driving the pointer.
#[test]
fn a_drag_whose_touch_is_canceled_drops_nothing_without_wl_touch() {
    a_canceled_touch_drops_nothing(&["--drag-out", "a word", "--take-drag", TEXT, "--no-touch"]);
}

fn a_canceled_touch_drops_nothing(arguments: &[&str]) {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut client = compositor.client_with("app", arguments);
    let app = appeared(&mut chrome);
    touch(&mut chrome, &app, DOWN);
    traces(&mut client, "drag out handled");
    touch(&mut chrome, &app, MOVED);
    traces(&mut client, "drag action: ");

    touch(&mut chrome, &app, Touch::Cancel { time: 2 });

    traces(&mut client, "drag left");
    assert!(
        !client.trace().contains("drag dropped"),
        "the canceled drag dropped:\n{}",
        client.trace()
    );
}

/// A finger on one window can't drag out of another.
#[test]
fn a_window_cannot_drag_with_a_finger_on_another() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut touched = compositor.client("touched");
    let touched_app = appeared(&mut chrome);
    let mut other = compositor.client_with(
        "other",
        &["--drag-out", "its own", "--drag-out-when-entered"],
    );
    let other_app = appeared(&mut chrome);

    touch(&mut chrome, &touched_app, DOWN);
    traces(&mut touched, "down(");
    point(&mut chrome, &other_app);
    traces(&mut other, "drag out handled");
    touch(&mut chrome, &touched_app, MOVED);
    traces(&mut touched, "touch_motion(");
}

const DOWN: Touch = Touch::Down {
    id: 0,
    time: 0,
    x: 10.0,
    y: 10.0,
};
const MOVED: Touch = Touch::Motion {
    id: 0,
    time: 1,
    x: 20.0,
    y: 20.0,
};

fn touch(chrome: &mut test_chrome::Chrome, app_id: &str, touch: Touch) {
    chrome
        .say(&ChromeMessage::Touch {
            app_id: app_id.to_string(),
            touch,
        })
        .expect("the chrome can touch");
}

fn press(chrome: &mut test_chrome::Chrome, app_id: &str) {
    point(chrome, app_id);
    button(chrome, app_id, true);
}

fn release(chrome: &mut test_chrome::Chrome, app_id: &str) {
    button(chrome, app_id, false);
}

fn point(chrome: &mut test_chrome::Chrome, app_id: &str) {
    point_at(chrome, app_id, (10.0, 10.0));
}

fn point_at(chrome: &mut test_chrome::Chrome, app_id: &str, (x, y): (f64, f64)) {
    chrome
        .say(&ChromeMessage::PointerMotion {
            app_id: app_id.to_string(),
            x,
            y,
            moved: true,
        })
        .expect("the chrome can move");
}

fn place(chrome: &mut test_chrome::Chrome, app_id: &str, position: [f64; 2], size: [f64; 2]) {
    chrome
        .say(&ChromeMessage::SetAppBounds {
            app_id: app_id.to_string(),
            position,
            size,
        })
        .expect("the chrome can place a window");
}

fn button(chrome: &mut test_chrome::Chrome, app_id: &str, pressed: bool) {
    chrome
        .say(&ChromeMessage::PointerButton {
            app_id: app_id.to_string(),
            button: BTN_LEFT,
            pressed,
        })
        .expect("the chrome can press");
}

fn appeared(chrome: &mut test_chrome::Chrome) -> String {
    let appeared = chrome
        .wait_for(|message| matches!(message, HostMessage::AppAppeared { .. }))
        .expect("a client that opened a window is announced to the chrome");
    let HostMessage::AppAppeared { app_id, .. } = appeared else {
        unreachable!("the wait matched on this variant")
    };
    app_id
}

fn traces(client: &mut Client, line: &str) {
    assert!(
        client.wait_for_trace(line, 1),
        "the client never traced `{line}`; it traced:\n{}",
        client.trace()
    );
}
