//! Tells when someone begins to speak and when they pause, from the meter's
//! levels.

use std::collections::VecDeque;

use crate::level::LEVELS;

/// How far above the room a level is speech. Levels run from 0 to 1.
const ABOVE_ROOM: f32 = 0.15;

/// The room is the quietest of this many levels: even without a pause, speech
/// falls quiet between words.
const ROOM: usize = 5 * LEVELS;

/// A knock is shorter than this many loud levels in a row.
const KNOCK: usize = 3;

/// The quiet levels that end what was said, about 1.25 s: longer than a
/// breath, and than most stops for a word.
const PAUSE: usize = LEVELS * 5 / 4;

/// Whether someone speaks, has not yet, or has paused.
#[derive(Default)]
pub struct Speaker {
    latest: VecDeque<f32>,
    loud: usize,
    quiet: usize,
    begun: bool,
}

impl Speaker {
    pub fn hear(&mut self, level: f32) {
        if self.latest.len() == ROOM {
            self.latest.pop_front();
        }
        self.latest.push_back(level);
        let room = self.latest.iter().copied().fold(f32::INFINITY, f32::min);
        if level > room + ABOVE_ROOM {
            self.loud += 1;
            self.quiet = 0;
        } else {
            self.loud = 0;
            self.quiet += 1;
        }
        self.begun |= self.loud == KNOCK;
    }

    pub fn begun(&self) -> bool {
        self.begun
    }

    /// Whether they spoke, and have been quiet long enough to be done.
    pub fn paused(&self) -> bool {
        self.begun && self.quiet >= PAUSE
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn heard(parts: &[(f32, usize)]) -> Speaker {
        let mut speaker = Speaker::default();
        for &(level, times) in parts {
            for _ in 0..times {
                speaker.hear(level);
            }
        }
        speaker
    }

    #[test]
    fn a_silence_and_a_knock_begin_nothing() {
        assert!(!heard(&[(0.0, 100)]).begun());
        assert!(!heard(&[(0.0, 10), (0.9, KNOCK - 1), (0.0, 100)]).begun());
    }

    #[test]
    fn it_pauses_after_speech_and_not_for_a_breath() {
        assert!(!heard(&[(0.0, 5), (0.6, 10), (0.0, PAUSE - 1)]).paused());
        assert!(heard(&[(0.0, 5), (0.6, 10), (0.0, PAUSE)]).paused());
        assert!(!heard(&[(0.0, 5), (0.6, 10), (0.0, PAUSE), (0.6, 1)]).paused());
    }

    #[test]
    fn a_noisy_room_is_quiet() {
        assert!(!heard(&[(0.35, 100)]).begun());
        assert!(heard(&[(0.35, 20), (0.7, 10), (0.35, PAUSE)]).paused());
    }

    #[test]
    fn a_noise_that_starts_after_the_speech_is_soon_the_room() {
        assert!(heard(&[(0.0, 5), (0.7, 10), (0.35, ROOM + PAUSE)]).paused());
    }
}
