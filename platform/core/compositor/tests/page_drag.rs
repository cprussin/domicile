//! A page's drag, dropped on a Wayland client.
//!
//! The chrome says what the drag carries and where it is, as the engine does;
//! `test-client --take-drag` is the window it goes over.

mod running;

use domicile_protocol::drag::{Drag, DragItem};
use domicile_protocol::{ChromeMessage, HostMessage};

use crate::running::{Client, Compositor};

const ONE_DISPLAY: &str = r#"
{ "output": { "displays": [{ "name": "left", "size": [1920, 1080] }] } }
"#;

/// As Chromium names an image's file.
const PICTURE: &str = r#"application/octet-stream;name="cat.png""#;

#[test]
fn a_dropped_image_reaches_the_client_it_was_dropped_on() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let (mut chrome, mut client, app) = a_client_taking(&compositor, PICTURE);
    carry_a_picture(&mut chrome);

    drag(&mut chrome, &app, Drag::Motion { x: 10.0, y: 10.0 });
    traces(&mut client, "drag entered: the picture");
    drag(&mut chrome, &app, Drag::Motion { x: 20.0, y: 20.0 });
    drag(&mut chrome, &app, Drag::Drop);
    traces(&mut client, "drag dropped");
}

/// A drag that comes back carries the same contents, without the chrome
/// saying them again.
#[test]
fn a_drag_that_leaves_drops_nothing_and_can_come_back() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let (mut chrome, mut client, app) = a_client_taking(&compositor, PICTURE);
    carry_a_picture(&mut chrome);

    drag(&mut chrome, &app, Drag::Motion { x: 10.0, y: 10.0 });
    traces(&mut client, "drag entered: the picture");
    drag(&mut chrome, &app, Drag::Leave);
    traces(&mut client, "drag left");
    assert!(
        !client.trace().contains("drag dropped"),
        "a drag that left was dropped; it traced:\n{}",
        client.trace()
    );

    drag(&mut chrome, &app, Drag::Motion { x: 10.0, y: 10.0 });
    assert!(
        client.wait_for_trace("drag entered: the picture", 2),
        "the drag did not come back; it traced:\n{}",
        client.trace()
    );
    drag(&mut chrome, &app, Drag::Drop);
    traces(&mut client, "drag dropped");
}

/// A page says a drag entered one window before it says it left the other.
#[test]
fn a_drag_from_one_window_to_the_next_drops_on_the_next() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let (mut chrome, mut first, first_app) = a_client_taking(&compositor, PICTURE);
    let mut next = compositor.client_with("next", &["--take-drag", PICTURE]);
    let next_app = appeared(&mut chrome);
    carry_a_picture(&mut chrome);

    drag(&mut chrome, &first_app, Drag::Motion { x: 10.0, y: 10.0 });
    traces(&mut first, "drag entered: the picture");
    drag(&mut chrome, &next_app, Drag::Motion { x: 10.0, y: 10.0 });
    drag(&mut chrome, &first_app, Drag::Leave);
    traces(&mut first, "drag left");
    traces(&mut next, "drag entered: the picture");
    drag(&mut chrome, &next_app, Drag::Drop);
    traces(&mut next, "drag dropped");
}

#[test]
fn a_drag_ends_with_the_chrome_that_ran_it() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let (mut chrome, mut client, app) = a_client_taking(&compositor, PICTURE);
    carry_a_picture(&mut chrome);

    drag(&mut chrome, &app, Drag::Motion { x: 10.0, y: 10.0 });
    traces(&mut client, "drag entered: the picture");
    drop(chrome);
    traces(&mut client, "drag left");
}

/// A page that crashes in a drag never ends it. The pointer moving over a
/// window again does, or the window would never hear the pointer.
#[test]
fn the_pointer_ends_a_drag_its_page_never_did() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let (mut chrome, mut client, app) = a_client_taking(&compositor, PICTURE);
    carry_a_picture(&mut chrome);

    drag(&mut chrome, &app, Drag::Motion { x: 10.0, y: 10.0 });
    traces(&mut client, "drag entered: the picture");
    chrome
        .say(&ChromeMessage::PointerMotion {
            app_id: app.clone(),
            x: 30.0,
            y: 30.0,
            moved: true,
        })
        .expect("the chrome can move");
    traces(&mut client, "drag left");
    chrome
        .wait_for(
            |message| matches!(message, HostMessage::AppCursor { app_id, .. } if *app_id == app),
        )
        .expect("the pointer enters the window again");
}

/// A window may read a drop after the next drag starts. It reads what was
/// dropped on it.
#[test]
fn a_drop_read_late_is_the_drop_not_the_next_drag() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut client = compositor.client_with("app", &["--take-drag", PICTURE, "--keep-drops"]);
    let app = appeared(&mut chrome);

    carry_a_picture(&mut chrome);
    drag(&mut chrome, &app, Drag::Motion { x: 10.0, y: 10.0 });
    traces(&mut client, "drag entered: the picture");
    drag(&mut chrome, &app, Drag::Drop);
    traces(&mut client, "drag dropped");

    // "another one"
    carry(&mut chrome, "YW5vdGhlciBvbmU=");
    drag(&mut chrome, &app, Drag::Motion { x: 10.0, y: 10.0 });
    traces(&mut client, "drag entered: another one");
    traces(&mut client, "kept drop: the picture");
}

/// The window under a drag didn't start it, so it can't put its own in its
/// place.
#[test]
fn a_window_under_a_pages_drag_cannot_take_it_over() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut client = compositor.client_with(
        "app",
        &[
            "--take-drag",
            PICTURE,
            "--drag-out",
            "its own",
            "--drag-out-when-entered",
        ],
    );
    let app = appeared(&mut chrome);

    carry_a_picture(&mut chrome);
    drag(&mut chrome, &app, Drag::Motion { x: 10.0, y: 10.0 });
    traces(&mut client, "drag out handled");
    drag(&mut chrome, &app, Drag::Leave);
    traces(&mut client, "drag left");
    // A drag that another replaces is dropped where it is.
    assert!(
        !client.trace().contains("drag dropped"),
        "the window ended the page's drag; it traced:\n{}",
        client.trace()
    );
}

fn a_client_taking(
    compositor: &Compositor,
    mime_type: &str,
) -> (test_chrome::Chrome, Client, String) {
    let mut chrome = compositor.chrome();
    let client = compositor.client_with("app", &["--take-drag", mime_type]);
    let app = appeared(&mut chrome);
    (chrome, client, app)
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

fn carry_a_picture(chrome: &mut test_chrome::Chrome) {
    // "the picture"
    carry(chrome, "dGhlIHBpY3R1cmU=");
}

/// Carries an image whose bytes are `data` in base64, as Chromium does.
fn carry(chrome: &mut test_chrome::Chrome, data: &str) {
    chrome
        .say(&ChromeMessage::DragContents {
            items: vec![
                DragItem {
                    mime_types: vec!["text/uri-list".into()],
                    data: "aHR0cHM6Ly9leGFtcGxlLmNvbS8=".into(),
                },
                DragItem {
                    mime_types: vec![PICTURE.into(), "image/png".into()],
                    data: data.into(),
                },
            ],
        })
        .expect("the chrome can say what a drag carries");
}

fn drag(chrome: &mut test_chrome::Chrome, app_id: &str, drag: Drag) {
    chrome
        .say(&ChromeMessage::Drag {
            app_id: app_id.to_string(),
            drag,
        })
        .expect("the chrome can drag");
}

fn traces(client: &mut Client, line: &str) {
    assert!(
        client.wait_for_trace(line, 1),
        "the client never traced `{line}`; it traced:\n{}",
        client.trace()
    );
}
