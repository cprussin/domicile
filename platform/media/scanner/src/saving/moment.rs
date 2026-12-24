//! The time now, as the files say it.

use std::time::{SystemTime, UNIX_EPOCH};

/// A time in UTC, to the second.
#[derive(Debug, PartialEq)]
pub struct Moment {
    year: u64,
    month: u64,
    day: u64,
    hour: u64,
    minute: u64,
    second: u64,
}

impl Moment {
    pub fn now() -> Self {
        // A clock set before 1970 is wrong anyway.
        let since = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default();
        Self::of(since.as_secs())
    }

    fn of(seconds: u64) -> Self {
        // Days from March 1 of the year 0, so a leap day ends its year.
        let days = seconds / 86_400 + 719_468;
        let era = days / 146_097;
        let of_era = days % 146_097;
        let year = (of_era - of_era / 1_460 + of_era / 36_524 - of_era / 146_096) / 365;
        let of_year = of_era - (365 * year + year / 4 - year / 100);
        let from_march = (5 * of_year + 2) / 153;
        let month = if from_march < 10 {
            from_march + 3
        } else {
            from_march - 9
        };
        Self {
            year: era * 400 + year + u64::from(month <= 2),
            month,
            day: of_year - (153 * from_march + 2) / 5 + 1,
            hour: seconds / 3_600 % 24,
            minute: seconds / 60 % 60,
            second: seconds % 60,
        }
    }

    /// As in a PDF's document information.
    pub fn as_pdf(&self) -> String {
        let Self {
            year,
            month,
            day,
            hour,
            minute,
            second,
        } = self;
        format!("D:{year:04}{month:02}{day:02}{hour:02}{minute:02}{second:02}Z")
    }

    /// As in XMP.
    pub fn as_iso(&self) -> String {
        let Self {
            year,
            month,
            day,
            hour,
            minute,
            second,
        } = self;
        format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seconds_are_a_date() {
        assert_eq!(Moment::of(0).as_iso(), "1970-01-01T00:00:00Z");
        assert_eq!(Moment::of(1_709_208_000).as_iso(), "2024-02-29T12:00:00Z");
        assert_eq!(Moment::of(1_798_761_599).as_pdf(), "D:20261231235959Z");
    }
}
