//! Windows drawn in shared memory, as the engine restarts under them.
//!
//! The engine is a fake that takes a window in memory only while it composites
//! in memory. Unless a test says otherwise, the compositor has no EGL or libgbm,
//! so it cannot copy one to the GPU.

mod engine;
mod raw;
mod running;

use crate::engine::{FakeEngine, Joined};
use crate::raw::{Raw, Shown};
use crate::running::Compositor;

const ONE_DISPLAY: &str = r#"
{ "output": { "displays": [{ "name": "left", "size": [1920, 1080] }] } }
"#;

/// The window geometry its client declared, and the crop the engine is given.
const GEOMETRY: (i32, i32, i32, i32) = (4, 5, 40, 30);
const CROP: &str = "4,5 40x30";

/// A desktop whose engine composites in memory and shows one window, which
/// drew once.
struct Desk {
    engine: FakeEngine,
    compositor: Compositor,
    client: Raw,
    window: Shown,
}

impl Desk {
    fn up() -> (Desk, Joined) {
        Desk::up_on(FakeEngine::built())
    }

    fn up_on(engine: FakeEngine) -> (Desk, Joined) {
        let compositor = Compositor::started_on_an_engine(
            ONE_DISPLAY,
            &engine.socket(),
            &[("LD_LIBRARY_PATH", &engine.library_path())],
        );
        let mut run = engine.joined();
        drop(compositor.chrome());
        run.composites_in_memory(true);
        compositor.wait_for_log("fell back to software compositing");

        let mut client = Raw::connected(&compositor);
        let window = client.window();
        client.configured(&window);
        let (x, y, width, height) = GEOMETRY;
        window.xdg_surface.set_window_geometry(x, y, width, height);
        client.draw(&window.surface, (64, 48));
        client.waits_for("buffer released", 1);
        assert_created(&mut run);
        run.embeds(1, 1);
        assert_eq!(run.hears(), "imported 1 64x48");
        assert!(run.hears().starts_with(&format!("shown 1 {CROP}")));

        let desk = Desk {
            engine,
            compositor,
            client,
            window,
        };
        (desk, run)
    }

    /// The engine dies, and the page of the next one says hello.
    fn restart(&self, mut run: Joined, deaths: usize) -> Joined {
        run.dies();
        self.compositor
            .wait_for_log_times("was drawing through went away", deaths);
        drop(self.compositor.chrome());
        let mut next = self.engine.joined();
        assert_created(&mut next);
        next
    }

    /// The engine restarts onto the GPU, and refuses the window's frame.
    fn restart_onto_the_gpu(&self, run: Joined, deaths: usize) -> Joined {
        let mut run = self.restart(run, deaths);
        run.composites_in_memory(false);
        run.embeds(1, 1);
        assert_eq!(run.hears(), "refused 1 memory");
        run
    }
}

/// The only window's surface is asked for.
#[track_caller]
fn assert_created(run: &mut Joined) {
    let created = run.hears();
    assert!(created.starts_with("created 1 "), "{created}");
}

/// The frame a restarted engine refused goes up, cropped as it was, once an
/// engine takes it. Its client draws nothing.
#[test]
fn a_refused_frame_shows_once_the_engine_takes_it() {
    let (mut desk, run) = Desk::up();
    let mut run = desk.restart_onto_the_gpu(run, 1);

    run.composites_in_memory(true);

    assert_eq!(run.hears(), "imported 1 64x48");
    assert_eq!(run.hears(), format!("shown 1 {CROP} at the newest box"));
    desk.client.roundtrip();
    assert_eq!(desk.client.heard("buffer released"), 1);
}

/// The compositor may never have drawn on the GPU when it has a kept frame to
/// copy there.
#[test]
fn a_refused_frame_opens_the_gpu_it_is_copied_to() {
    let (desk, run) = Desk::up_on(FakeEngine::beside_the_graphics());
    assert!(
        !desk.compositor.loaded_the_driver(),
        "nothing has been drawn on the GPU yet"
    );

    let _run = desk.restart_onto_the_gpu(run, 1);

    desk.compositor.wait_for_the_driver();
}

/// A frame its client drew after the refusal shows, not the refused one.
#[test]
fn a_newer_frame_shows_instead_of_a_refused_one() {
    let (mut desk, run) = Desk::up();
    let mut run = desk.restart_onto_the_gpu(run, 1);

    desk.client.draw(&desk.window.surface, (64, 50));
    desk.client.waits_for("buffer released", 2);
    run.composites_in_memory(true);

    assert_eq!(run.hears(), "imported 1 64x50");
    assert!(run.hears().starts_with(&format!("shown 1 {CROP}")));
    // Nothing of the older frame follows.
    desk.client.draw(&desk.window.surface, (64, 52));
    desk.client.flush();
    assert_eq!(run.hears(), "imported 1 64x52");
}

/// A frame drawn before the compositor hears where the engine composites is
/// refused too, and shows once the engine takes it.
#[test]
fn a_frame_drawn_as_the_engine_comes_up_is_not_lost() {
    let (mut desk, run) = Desk::up();
    let mut run = desk.restart(run, 1);
    run.embeds(1, 1);
    assert_eq!(run.hears(), "refused 1 memory");
    desk.client.draw(&desk.window.surface, (64, 50));
    desk.client.flush();
    assert_eq!(run.hears(), "refused 1 memory");

    run.composites_in_memory(true);

    assert_eq!(run.hears(), "imported 1 64x50");
    assert!(run.hears().starts_with(&format!("shown 1 {CROP}")));
}

/// A window that closed has nothing left to show.
#[test]
fn a_refused_frame_goes_with_its_window() {
    let (mut desk, run) = Desk::up();
    let mut run = desk.restart_onto_the_gpu(run, 1);

    desk.client.hide(&desk.window);
    desk.client.roundtrip();
    run.composites_in_memory(true);
    desk.compositor
        .wait_for_log_times("fell back to software compositing", 2);

    let mut other = Raw::connected(&desk.compositor);
    other.drawn_window((32, 32));
    other.flush();
    let created = run.hears();
    assert!(created.starts_with("created 2 "), "{created}");
}

/// The kept frame is still there for the engine after the next, which numbers
/// its boxes afresh.
#[test]
fn a_refused_frame_outlives_another_restart() {
    let (mut desk, run) = Desk::up();
    let run = desk.restart_onto_the_gpu(run, 1);
    desk.client.draw(&desk.window.surface, (64, 50));
    desk.client.waits_for("buffer released", 2);

    let mut run = desk.restart(run, 2);
    run.composites_in_memory(true);
    run.embeds(1, 1);

    assert_eq!(run.hears(), "imported 1 64x50");
    assert_eq!(run.hears(), format!("shown 1 {CROP} at the newest box"));
}

/// An engine that dies before its page embeds the window leaves the window's
/// frame to the next.
#[test]
fn a_frame_waiting_for_its_page_outlives_the_engine() {
    let (desk, run) = Desk::up();
    let run = desk.restart(run, 1);

    let mut run = desk.restart(run, 2);
    run.composites_in_memory(true);
    run.embeds(1, 1);

    assert_eq!(run.hears(), "imported 1 64x48");
    assert_eq!(run.hears(), format!("shown 1 {CROP} at the newest box"));
}

/// A frame drawn while an older one waits for its page shows, not the older
/// one, though the engine falls back as the page embeds the window.
#[test]
fn a_kept_frame_shows_instead_of_an_older_one_waiting_for_its_page() {
    let (mut desk, run) = Desk::up();
    let mut run = desk.restart(run, 1);
    run.composites_in_memory(false);
    desk.compositor
        .wait_for_log("a restarted engine composites on the GPU again");
    desk.client.draw(&desk.window.surface, (64, 50));
    desk.client.waits_for("buffer released", 2);

    run.falls_back_and_embeds(1, 1);

    assert_eq!(run.hears(), "imported 1 64x50");
    assert!(run.hears().starts_with(&format!("shown 1 {CROP}")));
    // Nothing of the older frame follows.
    desk.client.draw(&desk.window.surface, (64, 52));
    desk.client.flush();
    assert_eq!(run.hears(), "imported 1 64x52");
}

/// A commit with no buffer moves the crop over a kept frame, as it does over
/// one on screen.
#[test]
fn a_kept_frame_shows_as_its_client_last_mapped_it() {
    let (mut desk, run) = Desk::up();
    let mut run = desk.restart_onto_the_gpu(run, 1);

    desk.window.xdg_surface.set_window_geometry(6, 7, 30, 20);
    desk.window.surface.commit();
    desk.client.roundtrip();
    run.composites_in_memory(true);

    assert_eq!(run.hears(), "imported 1 64x48");
    let shown = run.hears();
    assert!(shown.starts_with("shown 1 6,7 30x20"), "{shown}");
}

/// An engine on the CPU that refuses a kept frame leaves its window blank, so
/// it is an error.
#[test]
fn a_kept_frame_the_engine_on_the_cpu_refuses_is_an_error() {
    let (desk, run) = Desk::up();
    let mut run = desk.restart_onto_the_gpu(run, 1);

    run.takes_nothing();
    run.composites_in_memory(true);

    assert_eq!(run.hears(), "refused 1 memory");
    desk.compositor
        .wait_for_log("the engine refused this window's kept frame");
}
