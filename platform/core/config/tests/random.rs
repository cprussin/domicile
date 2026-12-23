//! Random config files, reloads and temporary changes: whatever is written, it
//! is taken up or refused, and what is taken up can be used.

use std::panic::AssertUnwindSafe;

use domicile_config::{ConfigKey, ConfigStore, Connected, DisplayOverride, Written};
use domicile_protocol::DisplayTransform;
use serde_json::{json, Map, Value};
use test_noise::{text, words_in, Lines, Random};

fn number(name: &str, otherwise: u64) -> u64 {
    std::env::var(name).map_or(otherwise, |set| set.parse().expect(name))
}

/// Up to a few of the schema's sections: one that is refused refuses the file.
fn config(random: &mut Random, lines: &Lines, sections: &[(String, Value)]) -> Value {
    (0..random.below(4))
        .map(|_| {
            let (name, section) = &sections[random.below(sections.len())];
            (name.clone(), lines.value_of(random, section))
        })
        .collect::<Map<_, _>>()
        .into()
}

/// A config file's text, sometimes damaged.
fn written(random: &mut Random, value: &Value) -> String {
    let whole = value.to_string();
    match random.below(40) {
        0 => {
            let cut = random.below(whole.len() + 1);
            whole.chars().take(cut).collect()
        }
        1 => format!("{whole}{whole}"),
        2 => "[".repeat(100_000),
        3 => format!("{{\"theme\":{},{}", "{\"a\":".repeat(200), "}".repeat(201)),
        _ => whole,
    }
}

fn pixels(random: &mut Random) -> u32 {
    random.of(&[0, 1, 1080, 1920, 3840, 65_535, u32::MAX])
}

fn monitors(random: &mut Random, lines: &Lines) -> Vec<Connected> {
    (0..random.below(4))
        .map(|_| Connected {
            name: text(random, lines.words()),
            description: text(random, lines.words()),
            spelled_out: text(random, lines.words()),
            connector: random.of(&["", "eDP-1", "DP-1", "DP-1"]).to_string(),
            mode: (pixels(random), pixels(random)),
            modes: (0..random.below(3))
                .map(|_| (pixels(random), pixels(random)))
                .collect(),
        })
        .collect()
}

/// Uses all of what `store` holds, as the desktop does.
fn used(random: &mut Random, lines: &Lines, store: &ConfigStore) {
    let config = store.current();
    let connected = monitors(random, lines);
    config.output.desktop();
    config.output.matches(&connected);
    let _ = config.output.layout(&connected);
    let change = DisplayOverride {
        display: connected
            .first()
            .map_or_else(String::new, |monitor| monitor.name.clone()),
        enabled: random.of(&[None, Some(true), Some(false)]),
        mode: random.chance(30).then(|| (pixels(random), pixels(random))),
        refresh: random.chance(30).then(|| random.number()),
        position: random
            .chance(30)
            .then(|| (random.whole() as i32, random.whole() as i32)),
        scale: random.chance(30).then(|| random.number()),
        transform: random.of(&[None, Some(DisplayTransform::Rotate90)]),
        ..DisplayOverride::default()
    };
    if let Ok(output) = config.output.overridden(&connected, &[change]) {
        let _ = output.layout(&connected);
    }
    config.input.pointer_targets(&connected);
    config.input.keyboard.keymaps();
    config.idle.blank_after();
    config.idle.lock_after();
    config.lock.service();
    config.files.omit.omits(&text(random, lines.words()));
    config.browser.ordered_profiles().for_each(drop);
    // What is live can be written down and read back.
    let live = serde_json::to_string(config).expect("a config is JSON");
    if let Err(why) = Written::parse(&live) {
        panic!("a live config is refused: {why}\n{live}");
    }
}

/// The path of something in `value`, or of nothing.
fn path(random: &mut Random, lines: &Lines, value: &Value) -> Vec<ConfigKey> {
    let mut path = Vec::new();
    let mut at = value;
    while !random.chance(25) {
        match at {
            Value::Object(fields) if !fields.is_empty() && !random.chance(10) => {
                let (name, field) = fields.iter().nth(random.below(fields.len())).expect("one");
                path.push(ConfigKey::Name(name.clone()));
                at = field;
            }
            Value::Array(each) if !random.chance(10) => {
                let index = random.below(each.len() + 2);
                path.push(ConfigKey::Index(index));
                at = each.get(index).unwrap_or(&Value::Null);
            }
            _ => {
                path.push(match random.chance(20) {
                    true => ConfigKey::Index(random.whole() as usize),
                    false => ConfigKey::Name(text(random, lines.words())),
                });
                at = &Value::Null;
            }
        }
    }
    path
}

/// Answers how many of `steps` were taken up.
fn a_run(seed: u64, steps: usize) -> usize {
    let mut random = Random::seeded(seed);
    let schema = schemars::schema_for!(domicile_config::Config).to_value();
    let lines = Lines::of(
        &schema.to_string(),
        words_in(include_str!("../src/lib.rs")),
        2,
    );
    let sections: Vec<(String, Value)> = schema["properties"]
        .as_object()
        .expect("a config has sections")
        .clone()
        .into_iter()
        .collect();
    let mut store = ConfigStore::new(Written::default());
    let mut file = json!({});
    let mut taken = 0;
    for step in 0..steps {
        let done = std::panic::catch_unwind(AssertUnwindSafe(|| {
            let taken_up = match random.below(5) {
                0 | 1 => {
                    let new = config(&mut random, &lines, &sections);
                    let reloaded = store.reload_from_str(&written(&mut random, &new));
                    if reloaded.is_ok() {
                        file = new;
                    }
                    reloaded.is_ok()
                }
                2 => {
                    let new = lines.upset(&mut random, &file);
                    store.reload_from_str(&new.to_string()).is_ok()
                }
                3 => {
                    let from = match random.chance(50) {
                        true => file.clone(),
                        false => config(&mut random, &lines, &sections),
                    };
                    let at = path(&mut random, &lines, &from);
                    let value = at.iter().fold(from, |value, key| match key {
                        ConfigKey::Index(index) => value[*index].clone(),
                        ConfigKey::Name(name) => value[name.as_str()].clone(),
                    });
                    store.written_at(&at);
                    store
                        .set_override(at, lines.upset(&mut random, &value))
                        .is_ok()
                }
                _ => {
                    let at = path(&mut random, &lines, &file);
                    store.reset_overrides(&[at]).is_ok()
                }
            };
            used(&mut random, &lines, &store);
            taken_up
        }));
        match done {
            Ok(taken_up) => taken += usize::from(taken_up),
            Err(_) => panic!("seed {seed}, step {step}"),
        }
    }
    taken
}

#[test]
fn random_configs_are_taken_up_or_refused() {
    let steps = number("STEPS", 2000) as usize;
    let taken = a_run(number("SEED", 1), steps);
    assert!(taken > steps / 4, "only {taken} of {steps} were taken up");
}

/// Hours of it, by hand: `RUNS=1000 cargo test … -- --ignored`.
#[test]
#[ignore = "long; run by hand"]
fn random_configs_are_taken_up_or_refused_for_hours() {
    let first = number("SEED", 1);
    let failed: Vec<u64> = (first..first + number("RUNS", 50))
        .filter(|seed| std::panic::catch_unwind(|| a_run(*seed, 20_000)).is_err())
        .collect();
    assert!(failed.is_empty(), "seeds {failed:?}");
}
