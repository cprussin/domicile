//! Tells when someone begins to speak and when they pause, from the meter's
//! levels, over what the speakers play.

use std::collections::VecDeque;

use crate::level::LEVELS;

/// How far above the room a level is speech. Levels run from 0 to 1.
const ABOVE_ROOM: f32 = 0.15;

/// The same while the speakers play, some of which is always left over.
const ABOVE_LEFTOVERS: f32 = 0.25;

/// While the speakers play, a voice keeps most of its loudness when what they
/// play is taken out, and their own sound does not. This is 13.5 dB.
const KEPT: f32 = 0.3;

/// The room is the quietest of this many levels: even without a pause, speech
/// falls quiet between words.
const ROOM: usize = 5 * LEVELS;

/// A knock is shorter than this many loud levels in a row.
const KNOCK: usize = 3;

/// The quiet levels that end what was said, about 1.25 s: longer than a
/// breath, and than most stops for a word.
const PAUSE: usize = LEVELS * 5 / 4;

/// The microphone may still hear what played this many levels ago.
const ECHOES: usize = LEVELS / 2;

/// The levels of sound it takes to learn how the speakers sound in the room.
/// Until then their voice can't be told from the user's.
const LEARNED: usize = LEVELS;

/// Whether someone speaks, has not yet, or has paused.
#[derive(Default)]
pub struct Speaker {
    /// What the microphone heard, before anything was taken out: taking it out
    /// takes the room's own noise too.
    latest: VecDeque<f32>,
    loud: usize,
    quiet: usize,
    begun: bool,
    /// How many levels of sound the speakers have played.
    played: usize,
    /// The levels since they last played any.
    silent: Option<usize>,
}

impl Speaker {
    /// The speakers played this loud.
    pub fn play(&mut self, level: f32) {
        if level > 0.0 {
            self.played += 1;
            self.silent = Some(0);
        }
    }

    /// The microphone heard `raw`, which was `clean` without what the speakers
    /// played.
    pub fn hear(&mut self, raw: f32, clean: f32) {
        if self.latest.len() == ROOM {
            self.latest.pop_front();
        }
        self.latest.push_back(raw);
        let room = self.latest.iter().copied().fold(f32::INFINITY, f32::min);
        let echoes = self.silent.is_some_and(|levels| levels < ECHOES);
        self.silent = self.silent.map(|levels| levels + 1);
        let loud = if echoes {
            self.played >= LEARNED && clean > room + ABOVE_LEFTOVERS && clean > raw - KEPT
        } else {
            clean > room + ABOVE_ROOM
        };
        if loud {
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

    fn hears(speaker: &mut Speaker, parts: &[(f32, usize)]) {
        for &(level, times) in parts {
            for _ in 0..times {
                speaker.hear(level, level);
            }
        }
    }

    fn heard(parts: &[(f32, usize)]) -> Speaker {
        let mut speaker = Speaker::default();
        hears(&mut speaker, parts);
        speaker
    }

    /// The speakers play for `times`, heard as `raw` and then `clean`.
    fn plays(speaker: &mut Speaker, raw: f32, clean: f32, times: usize) {
        for _ in 0..times {
            speaker.play(0.8);
            speaker.hear(raw, clean);
        }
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

    #[test]
    fn the_speakers_are_not_the_user() {
        let mut speaker = heard(&[(0.0, 5)]);
        // Little is taken out before the room is learned.
        plays(&mut speaker, 0.8, 0.7, LEARNED - 1);
        plays(&mut speaker, 0.8, 0.4, 100);
        // The last of it still rings.
        hears(&mut speaker, &[(0.2, ECHOES - 1)]);
        assert!(!speaker.begun());
    }

    #[test]
    fn the_user_is_heard_over_the_speakers() {
        let mut speaker = heard(&[(0.0, 5)]);
        plays(&mut speaker, 0.8, 0.1, LEARNED);
        plays(&mut speaker, 0.8, 0.6, KNOCK);
        assert!(speaker.begun());
        // They go on after the user is done.
        plays(&mut speaker, 0.8, 0.1, PAUSE);
        assert!(speaker.paused());
    }

    #[test]
    fn once_the_speakers_are_done_a_quiet_voice_is_heard() {
        let mut speaker = heard(&[(0.0, 5)]);
        plays(&mut speaker, 0.8, 0.1, LEARNED);
        hears(&mut speaker, &[(0.0, ECHOES), (0.2, KNOCK)]);
        assert!(speaker.begun());
    }
}
