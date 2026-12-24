//! The server with clients that say anything, some of it broken on the way:
//! whatever one does, the next is served.

use std::io::{Read as _, Write as _};
use std::net::Shutdown;
use std::os::fd::OwnedFd;
use std::os::unix::net::UnixStream;
use std::sync::mpsc::Receiver;
use std::thread;
use std::time::{Duration, Instant};

use calloop::EventLoop;
use domicile_eis::recorded::{a_client, Recorded, Saw};
use domicile_eis::{serve, Capabilities, DeskInput, Eis};
use reis::ei;
use reis::event::{Connection, Device};
use test_noise::{damaged, each_seed, number, Random};

const PATIENCE: Duration = Duration::from_secs(20);

const EVERYTHING: Capabilities = Capabilities {
    pointer: true,
    pointer_absolute: true,
    keyboard: true,
    touch: true,
};

/// The devices a client granted [`EVERYTHING`] gets.
const DEVICES: usize = 4;

/// How long a client says nothing before its line is cut: once the server
/// waits for the rest of something damaged, both would wait forever.
const QUIET: Duration = Duration::from_millis(50);

/// Copies what `from` says to `to`, sometimes damaged.
fn passed_on(mut from: UnixStream, mut to: UnixStream, mut damage: Option<Random>) {
    let mut read = [0; 512];
    while let Ok(count @ 1..) = from.read(&mut read) {
        let mut said = read[..count].to_vec();
        if let Some(random) = &mut damage {
            if random.chance(10) {
                said = damaged(random, &said);
            }
        }
        if to.write_all(&said).is_err() {
            break;
        }
    }
    let _ = to.shutdown(Shutdown::Both);
}

/// The client's end of a socket whose way to `server` damages what is said.
fn a_bad_line(server: OwnedFd, random: Random) -> OwnedFd {
    let (client, line) = UnixStream::pair().expect("a pair");
    let server = UnixStream::from(server);
    server.set_nonblocking(false).expect("a socket that waits");
    let copy = |stream: &UnixStream| stream.try_clone().expect("a copy");
    let (to_server, from_server) = (copy(&server), server);
    let (from_client, to_client) = (copy(&line), line);
    from_client
        .set_read_timeout(Some(QUIET))
        .expect("a socket that gives up");
    thread::spawn(|| passed_on(from_client, to_server, Some(random)));
    thread::spawn(|| passed_on(from_server, to_client, None));
    client.into()
}

/// A number no hand or screen gives.
fn odd(random: &mut Random) -> f32 {
    random.of(&[
        0.0,
        -1.5,
        640.0,
        1279.9,
        1e30,
        f32::MAX,
        f32::INFINITY,
        f32::NAN,
    ])
}

fn code(random: &mut Random) -> u32 {
    random.of(&[0, 1, 30, 0x110, 700, i32::MAX as u32, u32::MAX])
}

fn say_something(random: &mut Random, connection: &Connection, devices: &[Device]) {
    let serial = connection.serial();
    let device = &devices[random.below(devices.len())];
    match random.below(10) {
        0 => device.device().start_emulating(serial, code(random)),
        1 => device.device().stop_emulating(serial),
        2..=4 => device.device().frame(serial, random.bits()),
        5 if random.chance(5) => device.device().release(),
        _ => {}
    }
    if let Some(pointer) = device.interface::<ei::Pointer>() {
        pointer.motion_relative(odd(random), odd(random));
    }
    if let Some(pointer) = device.interface::<ei::PointerAbsolute>() {
        pointer.motion_absolute(odd(random), odd(random));
    }
    if let Some(scroll) = device.interface::<ei::Scroll>() {
        scroll.scroll(odd(random), odd(random));
        scroll.scroll_discrete(random.whole() as i32, random.whole() as i32);
        scroll.scroll_stop(code(random), code(random), code(random));
    }
    if let Some(button) = device.interface::<ei::Button>() {
        let state = random.of(&[
            ei::button::ButtonState::Press,
            ei::button::ButtonState::Released,
        ]);
        button.button(code(random), state);
    }
    if let Some(keyboard) = device.interface::<ei::Keyboard>() {
        let state = random.of(&[
            ei::keyboard::KeyState::Press,
            ei::keyboard::KeyState::Released,
        ]);
        keyboard.key(code(random), state);
    }
    if let Some(touch) = device.interface::<ei::Touchscreen>() {
        match random.below(3) {
            0 => touch.down(code(random), odd(random), odd(random)),
            1 => touch.motion(code(random), odd(random), odd(random)),
            _ => touch.up(code(random)),
        }
    }
}

fn a_run(seed: u64, clients: usize) {
    let mut random = Random::seeded(seed);
    let mut event_loop = EventLoop::try_new().expect("a loop");
    let (eis, _captures) = serve(&event_loop.handle()).expect("it is served");
    let mut compositor = Recorded::default();
    compositor.engine_takes_input = random.chance(50);
    let mut serve_until = |compositor: &mut Recorded, seen: &Receiver<Saw>, what: &str| {
        let started = Instant::now();
        loop {
            match seen.try_recv() {
                Ok(saw) => return Some(saw),
                Err(std::sync::mpsc::TryRecvError::Disconnected) => return None,
                Err(std::sync::mpsc::TryRecvError::Empty) => {}
            }
            assert!(started.elapsed() < PATIENCE, "seed {seed}: {what}");
            event_loop
                .dispatch(Duration::from_millis(1), compositor)
                .expect("the loop goes on");
        }
    };
    let connect = |eis: &Eis| eis.connect(EVERYTHING).expect("it connects");

    let mut injected = 0;
    for _ in 0..clients {
        let (socket, session) = connect(&eis);
        let socket = a_bad_line(socket, Random::seeded(random.bits()));
        let mut says = Random::seeded(random.bits());
        let seen = a_client(socket, DEVICES, move |connection, devices| {
            for _ in 0..100 {
                say_something(&mut says, connection, devices);
            }
            connection.connection().disconnect();
        });
        while serve_until(&mut compositor, &seen, "a client is never let go").is_some() {}
        drop(session);
        injected += compositor.injected.len() + compositor.engine_injected.len();
        for input in &compositor.engine_injected {
            if let DeskInput::Pointer { x, y } = input {
                assert!(x.is_finite() && y.is_finite(), "seed {seed}: {input:?}");
            }
        }
        compositor.injected.clear();
        compositor.engine_injected.clear();
    }

    assert!(
        injected > clients,
        "seed {seed}: only {injected} got through"
    );

    let (socket, _session) = connect(&eis);
    let seen = a_client(socket, DEVICES, |_, _| {});
    let saw = serve_until(&mut compositor, &seen, "nobody is served");
    assert!(matches!(saw, Some(Saw::Devices(_))), "seed {seed}: {saw:?}");
}

#[test]
fn whatever_a_client_does_the_next_is_served() {
    a_run(number("SEED", 1), 30);
}

/// Hours of it, by hand: `RUNS=1000 cargo test … -- --ignored`.
#[test]
#[ignore = "long; run by hand"]
fn whatever_a_client_does_the_next_is_served_for_hours() {
    each_seed(|seed| a_run(seed, 1000));
}
