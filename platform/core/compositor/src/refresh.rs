//! When the screens refresh next, for frame callbacks no frame answers.
//!
//! A client may ask for a frame with a commit that draws nothing, and the
//! engine reports no frame for one. Answered at once, a client that waits this
//! way asks again at once, and it and the compositor each take a whole core.
//! So those callbacks go out once a refresh, as a drawn frame's do.

use std::time::Duration;

/// The refresh rate of a screen that reports none, in mHz.
const ASSUMED_MHZ: u32 = 60_000;

/// How long the fastest of screens refreshing at `rates` mHz shows a frame.
pub fn shortest(rates: impl Iterator<Item = i32>) -> Duration {
    let fastest = rates
        .filter_map(|rate| u32::try_from(rate).ok())
        .filter(|rate| *rate > 0)
        .max()
        .unwrap_or(ASSUMED_MHZ);
    Duration::from_secs(1_000) / fastest
}

/// How long after `now` the next of refreshes `apart` falls. Never zero: a
/// refresh at `now` is over.
pub fn until_the_next(now: Duration, apart: Duration) -> Duration {
    let since = now.as_nanos() % apart.as_nanos();
    let since = u64::try_from(since).expect("less than `apart`, under 1000 s");
    apart - Duration::from_nanos(since)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_fastest_screen_sets_the_time_between_refreshes() {
        let rates = [60_000, 144_000, 0].into_iter();
        assert_eq!(shortest(rates), Duration::from_nanos(6_944_444));
    }

    #[test]
    fn a_screen_with_no_known_rate_refreshes_60_times_a_second() {
        let sixtieth = Duration::from_nanos(16_666_666);
        assert_eq!(shortest([0].into_iter()), sixtieth);
        assert_eq!(shortest([].into_iter()), sixtieth);
    }

    #[test]
    fn the_next_refresh_is_what_is_left_of_this_one() {
        let apart = Duration::from_millis(10);
        assert_eq!(
            until_the_next(Duration::from_millis(1_003), apart),
            Duration::from_millis(7)
        );
    }

    #[test]
    fn a_refresh_that_falls_now_is_over() {
        let apart = Duration::from_millis(10);
        assert_eq!(until_the_next(Duration::from_millis(20), apart), apart);
    }
}
