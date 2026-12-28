//! A native window's drag, dropped on another.

mod running;

use domicile_protocol::drag::Drag;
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

/// The browser runs a drag of its own with what the window's carries, and its
/// steps move the window's.
#[test]
fn a_windows_drag_goes_over_the_pages_and_back() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut from = compositor.client_with("from", &["--drag-out", "a word"]);
    let from_app = appeared(&mut chrome);
    let mut to = compositor.client_with("to", &["--take-drag", TEXT]);
    let to_app = appeared(&mut chrome);

    press(&mut chrome, &from_app);
    traces(&mut from, "drag out handled");
    let told = chrome
        .wait_for(|message| matches!(message, HostMessage::WindowDrag { .. }))
        .expect("the browser hears of the drag");
    let HostMessage::WindowDrag { items, .. } = told else {
        unreachable!("the wait matched on this variant")
    };
    // "a word"
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].data, "YSB3b3Jk");

    drag(&mut chrome, &to_app, Drag::Motion { x: 10.0, y: 10.0 });
    traces(&mut to, "drag entered: a word");
    drag(&mut chrome, &to_app, Drag::Leave);
    traces(&mut to, "drag left");
    drag(&mut chrome, &to_app, Drag::Motion { x: 20.0, y: 20.0 });
    assert!(
        to.wait_for_trace("drag entered: a word", 2),
        "{}",
        to.trace()
    );
    // The page says the drop, and the window that was pressed the release.
    drag(&mut chrome, &to_app, Drag::Drop);
    button(&mut chrome, &from_app, false);
    traces(&mut to, "drag dropped");
}

/// Dropped on a page, the window's own drag drops on no window.
#[test]
fn a_windows_drag_dropped_on_a_page_drops_on_no_window() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut from = compositor.client_with("from", &["--drag-out", "a word"]);
    let from_app = appeared(&mut chrome);
    let mut to = compositor.client_with("to", &["--take-drag", TEXT]);
    let to_app = appeared(&mut chrome);

    press(&mut chrome, &from_app);
    traces(&mut from, "drag out handled");
    drag(&mut chrome, &to_app, Drag::Motion { x: 10.0, y: 10.0 });
    traces(&mut to, "drag entered: a word");
    drag(&mut chrome, &to_app, Drag::Leave);
    button(&mut chrome, &from_app, false);
    traces(&mut to, "drag left");
    // The seat is free again.
    point(&mut chrome, &to_app);
    chrome
        .wait_for(
            |message| matches!(message, HostMessage::AppCursor { app_id, .. } if *app_id == to_app),
        )
        .expect("the pointer enters the window");
    assert!(!to.trace().contains("drag dropped"), "{}", to.trace());
}

/// A drag whose release never came, as a page that took it may lose it. The
/// next press ends it, dropping nothing on the window under it, and is that
/// window's.
#[test]
fn a_press_after_a_drags_lost_release_is_only_a_press() {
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

    press(&mut chrome, &to_app);

    traces(&mut to, "button(");
    assert!(!to.trace().contains("drag dropped"), "{}", to.trace());
}

/// The same, pressing the window that was dragged from.
#[test]
fn a_window_whose_drags_release_was_lost_can_be_pressed_again() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut from = compositor.client_with("from", &["--drag-out", "a word"]);
    let from_app = appeared(&mut chrome);
    press(&mut chrome, &from_app);
    traces(&mut from, "drag out handled");

    press(&mut chrome, &from_app);

    assert!(from.wait_for_trace("button(", 2), "{}", from.trace());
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
    chrome
        .say(&ChromeMessage::PointerMotion {
            app_id: app_id.to_string(),
            x: 10.0,
            y: 10.0,
            moved: true,
        })
        .expect("the chrome can move");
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

fn drag(chrome: &mut test_chrome::Chrome, app_id: &str, drag: Drag) {
    chrome
        .say(&ChromeMessage::Drag {
            app_id: app_id.to_string(),
            drag,
        })
        .expect("the chrome can drag");
}
