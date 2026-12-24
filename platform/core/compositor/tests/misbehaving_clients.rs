//! A client that breaks every protocol ends no one but itself: the compositor
//! still answers the next one.

mod misbehaving;
mod running;

use std::time::Duration;

use domicile_protocol::{ChromeMessage, HostMessage};
use test_chrome::Chrome;

use crate::misbehaving::{answers, memory, misbehave, Client, Random};
use crate::running::Compositor;

const ONE_DISPLAY: &str = r#"
{ "output": { "displays": [{ "name": "left", "size": [1920, 1080] }] } }
"#;

const TWO_DISPLAYS: &str = r#"
{ "output": { "displays": [
  { "name": "left", "size": [1920, 1080] },
  { "name": "right", "position": [1920, 0], "size": [1280, 720], "scale": 2 }
] } }
"#;

const PATIENCE: Duration = Duration::from_secs(20);

fn number(name: &str, otherwise: u64) -> u64 {
    std::env::var(name)
        .ok()
        .and_then(|text| text.parse().ok())
        .unwrap_or(otherwise)
}

/// A shell that acts on every window at random until the compositor goes.
fn a_shell(socket: std::path::PathBuf, seed: u64, locks: bool) {
    let mut random = Random::seeded(seed);
    let mut chrome = Chrome::connect(&socket, Duration::from_secs(20)).expect("a chrome");
    let mut apps: Vec<String> = Vec::new();
    if locks {
        chrome.say(&ChromeMessage::Lock).expect("the lock");
    }
    while let Ok(message) = chrome.wait_for(|_| true) {
        chrome.pass_over_heard();
        if let HostMessage::AppAppeared { app_id, .. } = &message {
            apps.push(app_id.clone());
            if apps.len() > 12 {
                apps.remove(0);
            }
        }
        if locks && random.chance(3) {
            let lock = if random.chance(50) {
                ChromeMessage::Lock
            } else {
                ChromeMessage::Unlock {
                    passphrase: domicile_protocol::Passphrase::from(crate::running::THE_PASSPHRASE),
                }
            };
            if chrome.say(&lock).is_err() {
                return;
            }
        }
        if apps.is_empty() {
            continue;
        }
        for _ in 0..random.below(6) {
            let app_id = apps[random.below(apps.len())].clone();
            let x = random.below(500) as f64;
            let y = random.below(400) as f64;
            let say = match random.below(12) {
                0 | 1 => ChromeMessage::SetAppBounds {
                    app_id,
                    position: [x * 6.0 - 100.0, y],
                    size: [y, x],
                },
                2 | 3 => ChromeMessage::FocusApp { app_id },
                4 => ChromeMessage::FocusChrome,
                5 => ChromeMessage::CloseApp { app_id },
                6 | 7 => ChromeMessage::PointerMotion {
                    app_id,
                    x,
                    y,
                    moved: true,
                },
                8 => ChromeMessage::PointerButton {
                    app_id,
                    button: 0x110,
                    pressed: random.chance(50),
                },
                9 => ChromeMessage::Key {
                    app_id,
                    keycode: 30,
                    pressed: random.chance(50),
                    modifiers: None,
                },
                10 => ChromeMessage::PointerConstrained {
                    app_id,
                    active: random.chance(60),
                },
                _ => ChromeMessage::PointerLeave { app_id },
            };
            if chrome.say(&say).is_err() {
                return;
            }
        }
    }
}

/// A subsurface put above itself is no sibling of its own: the client is ended,
/// and only the client.
#[test]
fn a_subsurface_placed_over_itself_ends_its_client() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut client = Client::with_everything(&compositor.wayland_socket(), PATIENCE);
    client.open_a_window().expect("a window");
    client.nest_a_surface().expect("a subsurface");
    let surface = client.one("wl_surface").expect("the subsurface's").id;
    let subsurface = client.one("wl_subsurface").expect("a subsurface");
    client
        .call(subsurface, "place_above", |body| {
            body.uint(surface);
        })
        .expect("the request is sent");

    let error = client.error();
    assert!(
        error
            .as_ref()
            .is_some_and(|why| why.starts_with("wl_subsurface")),
        "the client is told why: {error:?}"
    );
    assert!(answers(&compositor.wayland_socket(), PATIENCE));
}

/// Each commit walks the tree under it, one call inside another.
#[test]
fn surfaces_nested_without_end_end_their_client() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut client = Client::with_everything(&compositor.wayland_socket(), PATIENCE);
    client.open_a_window().expect("a window");
    let mut parent = client.one("wl_surface").expect("the window's").id;
    for _ in 0..100 {
        let Ok(surface) = client.nest_a_surface_in(parent) else {
            break;
        };
        parent = surface;
    }

    let error = client.error();
    assert!(
        error
            .as_ref()
            .is_some_and(|why| why.contains("nested too deep")),
        "the client is told why: {error:?}"
    );
    assert!(answers(&compositor.wayland_socket(), PATIENCE));
}

/// Each commit compares every surface under it with every other.
#[test]
fn surfaces_nested_without_number_end_their_client() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut client = Client::with_everything(&compositor.wayland_socket(), PATIENCE);
    client.open_a_window().expect("a window");
    let window = client.one("wl_surface").expect("the window's").id;
    for _ in 0..1100 {
        if client.nest_a_surface_in(window).is_err() {
            break;
        }
    }

    let error = client.error();
    assert!(
        error
            .as_ref()
            .is_some_and(|why| why.contains("too many surfaces")),
        "the client is told why: {error:?}"
    );
    assert!(answers(&compositor.wayland_socket(), PATIENCE));
}

/// A tree can be built from its leaves, each step one level at the root.
#[test]
fn surfaces_nested_from_the_innermost_out_end_their_client() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut client = Client::with_everything(&compositor.wayland_socket(), PATIENCE);
    let wl_compositor = client.one("wl_compositor").expect("a compositor");
    let mut child = client
        .call(wl_compositor, "create_surface", |_| {})
        .expect("a surface");
    for _ in 0..100 {
        let Ok(parent) = client.call(wl_compositor, "create_surface", |_| {}) else {
            break;
        };
        if client.nest(child, parent).is_err() {
            break;
        }
        child = parent;
    }

    let error = client.error();
    assert!(
        error
            .as_ref()
            .is_some_and(|why| why.contains("nested too deep")),
        "the client is told why: {error:?}"
    );
    assert!(answers(&compositor.wayland_socket(), PATIENCE));
}

/// Placing a menu walks the menus under it.
#[test]
fn menus_opened_from_menus_without_end_end_their_client() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut client = Client::with_everything(&compositor.wayland_socket(), PATIENCE);
    client.open_a_window().expect("a window");
    let mut parent = client.one("xdg_surface").expect("the window's").id;
    for _ in 0..100 {
        let Ok(menu) = client.open_a_menu_from(parent) else {
            break;
        };
        parent = menu;
    }

    let error = client.error();
    assert!(
        error
            .as_ref()
            .is_some_and(|why| why.contains("nested too deep")),
        "the client is told why: {error:?}"
    );
    assert!(answers(&compositor.wayland_socket(), PATIENCE));
}

/// Nothing can draw on such a window or menu, or take its input.
#[test]
fn a_window_or_menu_on_a_destroyed_surface_ends_its_client() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    for request in ["get_toplevel", "get_popup"] {
        let mut client = Client::with_everything(&compositor.wayland_socket(), PATIENCE);
        let compositing = client.one("wl_compositor").expect("a compositor");
        let surface = client
            .call(compositing, "create_surface", |_| {})
            .expect("a surface");
        let shell = client.one("xdg_wm_base").expect("windows");
        let shown = client
            .call(shell, "get_xdg_surface", |body| {
                body.uint(surface);
            })
            .expect("sent");
        let place = client.a_place_for_a_menu().expect("sent");
        let surface = client.known(surface).expect("just made");
        client.call(surface, "destroy", |_| {}).expect("sent");
        client
            .show_as(shown, request, 0, place)
            .expect("the request is sent");

        let error = client.error();
        assert!(
            error
                .as_ref()
                .is_some_and(|why| why.contains("surface was destroyed")),
            "the client is told why: {error:?}"
        );
        assert!(answers(&compositor.wayland_socket(), PATIENCE));
    }
}

/// Only one of the two would close with the surface.
#[test]
fn a_second_window_or_menu_on_a_surface_ends_its_client() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    for request in ["get_toplevel", "get_popup"] {
        let mut client = Client::with_everything(&compositor.wayland_socket(), PATIENCE);
        let compositing = client.one("wl_compositor").expect("a compositor");
        let surface = client
            .call(compositing, "create_surface", |_| {})
            .expect("a surface");
        let place = client.a_place_for_a_menu().expect("sent");
        for _ in 0..2 {
            client.show(surface, request, 0, place).expect("sent");
        }

        let error = client.error();
        assert!(
            error.as_ref().is_some_and(|why| why.contains("already")),
            "the client is told why: {error:?}"
        );
        assert!(answers(&compositor.wayland_socket(), PATIENCE));
    }
}

/// Looking for the window under such a menu would never end.
#[test]
fn a_menu_opened_again_from_itself_ends_its_client() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut client = Client::with_everything(&compositor.wayland_socket(), PATIENCE);
    client.open_a_window().expect("a window");
    let window = client.one("xdg_surface").expect("the window's").id;
    let compositing = client.one("wl_compositor").expect("a compositor");
    let surface = client
        .call(compositing, "create_surface", |_| {})
        .expect("a surface");
    let place = client.a_place_for_a_menu().expect("sent");
    let menu = client
        .show(surface, "get_popup", window, place)
        .expect("sent");
    let seat = client.one("wl_seat").expect("a seat").id;
    let popup = client.one("xdg_popup").expect("the menu's");
    client
        .call(popup, "grab", |body| {
            body.uint(seat).uint(0);
        })
        .expect("sent");
    client
        .show(surface, "get_popup", menu, place)
        .expect("the request is sent");

    let error = client.error();
    assert!(
        error.as_ref().is_some_and(|why| why.contains("already")),
        "the client is told why: {error:?}"
    );
    assert!(answers(&compositor.wayland_socket(), PATIENCE));
}

/// `DRM_FORMAT_BIG_ENDIAN` is a flag, which is a format to the crate that names
/// them, but one with no name.
#[test]
fn a_dmabuf_of_no_format_ends_its_client() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut client = Client::with_everything(&compositor.wayland_socket(), PATIENCE);
    let dmabuf = client.one("zwp_linux_dmabuf_v1").expect("dmabufs");
    let params = client.call(dmabuf, "create_params", |_| {}).expect("sent");
    let params = client.known(params).expect("just made");
    client
        .call(params, "create", |body| {
            body.int(16).int(16).uint(1 << 31).uint(0);
        })
        .expect("the request is sent");

    let error = client.error();
    assert!(
        error
            .as_ref()
            .is_some_and(|why| why.starts_with("zwp_linux_buffer_params_v1")),
        "the client is told why: {error:?}"
    );
    assert!(answers(&compositor.wayland_socket(), PATIENCE));
}

/// A virtual keyboard's keymap is a file its client can cut short at any time,
/// or say is longer than it is.
#[test]
fn a_keymap_shorter_than_it_says_leaves_the_desktop_running() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut client = Client::with_everything(&compositor.wayland_socket(), PATIENCE);
    let seat = client.one("wl_seat").expect("a seat").id;
    let keyboards = client
        .one("zwp_virtual_keyboard_manager_v1")
        .expect("virtual keyboards");
    let keyboard = client
        .call(keyboards, "create_virtual_keyboard", |body| {
            // The new keyboard's id goes after the seat's.
            let id = std::mem::take(&mut body.bytes);
            body.uint(seat);
            body.bytes.extend(id);
        })
        .expect("sent");
    let keyboard = client.known(keyboard).expect("just made");
    for size in [0, 4096] {
        client
            .call(keyboard, "keymap", |body| {
                body.uint(1).uint(size);
                body.fds.push(memory(0));
            })
            .expect("the request is sent");
    }

    assert!(answers(&compositor.wayland_socket(), PATIENCE));
}

/// A client can destroy a window's `wl_surface` and keep its `xdg_toplevel`.
/// The window closes, so nothing goes on pointing at a surface that is gone.
#[test]
fn a_window_whose_surface_is_destroyed_closes() {
    let compositor = Compositor::started_with(ONE_DISPLAY);
    let mut chrome = compositor.chrome();
    let mut client = Client::with_everything(&compositor.wayland_socket(), PATIENCE);
    client.open_a_window().expect("a window");
    let appeared = chrome
        .wait_for(|message| matches!(message, HostMessage::AppAppeared { .. }))
        .expect("the window is announced");
    let HostMessage::AppAppeared { app_id, .. } = appeared else {
        unreachable!("the wait matched on this variant")
    };
    let surface = client.one("wl_surface").expect("the window's surface");
    client
        .call(surface, "destroy", |_| {})
        .expect("the request is sent");

    chrome
        .wait_for(|message| {
            *message
                == HostMessage::AppClosed {
                    app_id: app_id.clone(),
                }
        })
        .expect("the window closes with its surface");
    chrome
        .say(&ChromeMessage::PointerMotion {
            app_id,
            x: 5.0,
            y: 5.0,
            moved: true,
        })
        .expect("the pointer moves where it was");
    assert!(answers(&compositor.wayland_socket(), PATIENCE));
}

/// Each seed in `seeds` as `apps` clients at once, each sent `steps` steps of
/// random requests. Fails with what a client last said once the compositor has
/// panicked or stopped answering.
fn outlives(compositor: &Compositor, seeds: std::ops::Range<u64>, apps: u64, steps: usize) {
    for seed in seeds {
        let runs: Vec<_> = (0..apps)
            .map(|app| {
                let socket = compositor.wayland_socket();
                let seed = seed * apps + app;
                std::thread::spawn(move || misbehave(&socket, seed, steps, PATIENCE))
            })
            .collect();
        let said: Vec<String> = runs
            .into_iter()
            .map(|run| {
                let run = run.join().expect("a client ends");
                let last = run.said.len().saturating_sub(12);
                format!(
                    "{:?} {:?}\n{}",
                    run.ended,
                    run.error,
                    run.said[last..].join("\n")
                )
            })
            .collect();
        let answered = answers(&compositor.wayland_socket(), PATIENCE);
        let log = compositor.complaint();
        let panicked = log.split_once("panicked at").map(|(_, why)| why);
        assert!(
            answered && panicked.is_none(),
            "seed {seed}: answered: {answered}, panicked at: {}\nthe clients' last requests:\n{}",
            panicked
                .map(|why| why.chars().take(3000).collect::<String>())
                .unwrap_or_default(),
            said.join("\n\n"),
        );
    }
}

#[test]
fn clients_sending_random_requests_end_no_one_else() {
    let compositor = Compositor::started_with(TWO_DISPLAYS);
    outlives(&compositor, 0..10, 2, 60);
}

/// The test above, longer, with a shell acting on the windows, and locking the
/// desktop with `LOCKED=1`.
#[test]
#[ignore = "a long run: SEED, RUNS, APPS, STEPS and LOCKED choose it"]
fn many_clients_sending_random_requests_end_no_one_else() {
    let from = number("SEED", 1);
    let locks = number("LOCKED", 0) == 1;
    let compositor = Compositor::started_with(TWO_DISPLAYS);
    let socket = compositor.socket().to_path_buf();
    std::thread::spawn(move || a_shell(socket, from, locks));
    outlives(
        &compositor,
        from..from + number("RUNS", 200),
        number("APPS", 1),
        number("STEPS", 250) as usize,
    );
}
