//! Messages between an app and a program it spawned, broken: each is read or
//! refused.

use domicile_control::framed_json::{read_message, write_message};
use domicile_control::wire::{parse_response, Request};
use serde_json::json;
use test_noise::{damaged, each_seed, number, Random};

const LINES: [&str; 4] = [
    r#"{"type":"open_url","url":"https://a.example","profile":"work","agent":7}"#,
    r#"{"type":"run_app","root":"/apps","module":"a.js","fragment":"x"}"#,
    r#"{"type":"refused","why":"no"}"#,
    r#"{"type":"captured","file":"/tmp/a.png"}"#,
];

fn a_run(seed: u64, count: usize) {
    let mut random = Random::seeded(seed);
    for _ in 0..count {
        let mut sent = Vec::new();
        for _ in 0..3 {
            write_message(&mut sent, &json!({"a": [1, "two"]})).expect("it is written");
        }
        let sent = damaged(&mut random, &sent);
        let mut input = sent.as_slice();
        while let Ok(Some(_)) = read_message(&mut input) {}

        let line = random.of(&LINES);
        let line = damaged(&mut random, line.as_bytes());
        let line = String::from_utf8_lossy(&line);
        let _ = (
            serde_json::from_str::<Request>(&line),
            parse_response(&line),
        );
    }
}

#[test]
fn broken_messages_are_read_or_refused() {
    a_run(number("SEED", 1), 2000);
}

/// Hours of it, by hand: `RUNS=1000 cargo test … -- --ignored`.
#[test]
#[ignore = "long; run by hand"]
fn broken_messages_are_read_or_refused_for_hours() {
    each_seed(|seed| a_run(seed, 100_000));
}
