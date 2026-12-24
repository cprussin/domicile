use std::panic::{catch_unwind, RefUnwindSafe};

/// The environment's `name`, or `otherwise`.
pub fn number(name: &str, otherwise: u64) -> u64 {
    std::env::var(name).map_or(otherwise, |set| set.parse().expect(name))
}

/// Calls `run` with `RUNS` seeds, from `SEED` on, and names those that fail.
pub fn each_seed(run: impl Fn(u64) + RefUnwindSafe) {
    let first = number("SEED", 1);
    let failed: Vec<u64> = (first..first + number("RUNS", 50))
        .filter(|seed| catch_unwind(|| run(*seed)).is_err())
        .collect();
    assert!(failed.is_empty(), "seeds {failed:?}");
}
