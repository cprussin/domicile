//! What a program or a shell sends at random ends nothing: the desktop still
//! answers the next one.

mod noise;
mod running;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use test_noise::{Lines, Random};

use crate::noise::program::{Program, ANSWERED, SERVED};
use crate::noise::shell::Shell;
use crate::running::bus::Bus;
use crate::running::Compositor;

const TWO_DISPLAYS: &str = r#"
{ "output": { "displays": [
  { "name": "left", "size": [1920, 1080] },
  { "name": "right", "position": [1920, 0], "size": [1280, 720], "scale": 2 }
] } }
"#;

/// A config that runs nothing on the machine the test is on.
fn a_config(configs: &Lines, random: &mut Random) -> String {
    let mut config = configs.root(random);
    if let Some(sections) = config.as_object_mut() {
        sections.remove("startup");
        // One nobody may name fails the whole file.
        if random.chance(95) {
            sections.remove("$schema");
        }
    }
    config.to_string()
}

fn number(name: &str, otherwise: u64) -> u64 {
    std::env::var(name)
        .ok()
        .and_then(|text| text.parse().ok())
        .unwrap_or(otherwise)
}

/// Whether every service still answers a plain call.
fn answers(bus: &Bus) -> Result<(), String> {
    let (told, heard) = std::sync::mpsc::channel();
    let connection = bus.client();
    std::thread::spawn(move || {
        for name in SERVED {
            let answer = zbus::block_on(connection.call_method(
                Some(name),
                "/",
                Some("org.freedesktop.DBus.Peer"),
                "Ping",
                &(),
            ));
            let _ = told.send((name, answer.map(|_| ()).map_err(|why| why.to_string())));
        }
    });
    for name in SERVED {
        match heard.recv_timeout(Duration::from_secs(30)) {
            Ok((_, Ok(()))) => {}
            Ok((name, Err(why))) => return Err(format!("{name}: {why}")),
            Err(_) => return Err(format!("{name} never answered")),
        }
    }
    Ok(())
}

/// A program that may call everything there.
fn a_program(bus: &Bus, seed: u64, over: &Arc<AtomicBool>) -> Program {
    let connection = bus.client();
    for name in ANSWERED {
        zbus::block_on(connection.request_name(name)).expect("a name");
    }
    let program = Program::on(connection, seed);
    program.answer(seed ^ 1, over.clone());
    program
}

fn a_run(seed: u64, messages: usize) {
    let bus = Bus::started();
    // One bus for both, so a program is also what a service of the machine is.
    let compositor = Compositor::started_with_env(
        TWO_DISPLAYS,
        None,
        &[
            ("DBUS_SESSION_BUS_ADDRESS", &bus.address),
            ("DBUS_SYSTEM_BUS_ADDRESS", &bus.address),
        ],
    );
    let config = schemars::schema_for!(domicile_config::Config);
    let configs = Lines::of(&config.as_value().to_string(), [], 4);
    let mut random = Random::seeded(seed ^ 3);
    let _windows = [
        compositor.client_on_a_bus("one", &[], &bus.address),
        compositor.client_on_a_bus("two", &[], &bus.address),
    ];
    for name in SERVED {
        drop(bus.client_once(name));
    }
    let over = Arc::new(AtomicBool::new(false));
    let mut program = a_program(&bus, seed, &over);
    let mut shell = Shell::connected(compositor.socket(), seed ^ 2).expect("a shell connects");
    for round in 0..messages / 20 {
        if random.chance(10) {
            compositor.reconfigure(&a_config(&configs, &mut random));
        }
        // Either is dropped for what it said, as a broken one is.
        let again = seed ^ ((round as u64) << 32);
        if program.say(20).is_err() {
            program = a_program(&bus, again, &over);
        }
        if !seed.is_multiple_of(4) && shell.say(10).is_err() {
            match Shell::connected(compositor.socket(), again) {
                Ok(connected) => shell = connected,
                // The desktop is gone, which is told below.
                Err(_) => break,
            }
        }
    }
    let answered = answers(&bus);
    over.store(true, Ordering::Relaxed);
    let log = compositor.complaint();
    // With what it says next, which is why.
    let panicked = log
        .split_once("panicked at ")
        .map(|(_, why)| why.lines().take(2).collect::<Vec<_>>().join(" "));
    assert!(
        answered.is_ok() && panicked.is_none(),
        "seed {seed}: {answered:?} {panicked:?}\n{}",
        log.lines()
            .rev()
            .take(40)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect::<Vec<_>>()
            .join("\n")
    );
}

#[test]
fn random_messages_on_the_bus_end_nothing() {
    a_run(number("SEED", 1), number("MESSAGES", 400) as usize);
}

/// Hours of it, by hand: `RUNS=1000 cargo test … -- --ignored`.
#[test]
#[ignore = "long; run by hand"]
fn random_messages_on_the_bus_end_nothing_for_hours() {
    let first = number("SEED", 1);
    let mut failed = Vec::new();
    for seed in first..first + number("RUNS", 50) {
        let messages = number("MESSAGES", 2000) as usize;
        if std::panic::catch_unwind(|| a_run(seed, messages)).is_err() {
            failed.push(seed);
        }
    }
    assert!(failed.is_empty(), "seeds {failed:?}");
}
