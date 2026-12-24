//! Takes what the speakers play out of what the microphone hears, so a voice
//! over them is told from theirs.

use sonora::config::EchoCanceller;
use sonora::{AudioProcessing, Config, StreamConfig};

use crate::level::RATE;

/// What the microphone heard, before and after. Both are as long.
#[derive(Debug, Default, PartialEq)]
pub struct Cleaned {
    pub raw: Vec<f32>,
    pub clean: Vec<f32>,
}

pub struct Echo {
    canceller: AudioProcessing,
    /// The samples the canceller takes at a time, 10 ms.
    frame: usize,
    /// Less than a frame of each, whose rest is still to come.
    played: Vec<f32>,
    heard: Vec<f32>,
}

impl Default for Echo {
    /// One for this crate's samples.
    fn default() -> Self {
        Self::at(RATE)
    }
}

impl Echo {
    /// One for `rate` samples a second.
    pub fn at(rate: usize) -> Self {
        let rated = u32::try_from(rate).expect("a rate is some thousands");
        let mono = StreamConfig::new(rated, 1);
        let canceller = AudioProcessing::builder()
            .config(Config {
                echo_canceller: Some(EchoCanceller::default()),
                ..Config::default()
            })
            .capture_config(mono)
            .render_config(mono)
            .build();
        Self {
            canceller,
            frame: rate / 100,
            played: Vec::new(),
            heard: Vec::new(),
        }
    }

    /// The speakers played `samples`. The canceller finds out for itself how
    /// much later the microphone hears them.
    pub fn play(&mut self, samples: &[f32]) {
        self.played.extend_from_slice(samples);
        let mut unused = vec![0.0; self.frame];
        for frame in whole(self.frame, &mut self.played).chunks(self.frame) {
            self.canceller
                .process_render_f32(&[frame], &mut [&mut unused])
                .expect("a frame is as long as the canceller was told");
        }
    }

    /// What is left of `samples` without what the speakers played.
    pub fn hear(&mut self, samples: &[f32]) -> Cleaned {
        self.heard.extend_from_slice(samples);
        let mut cleaned = Cleaned::default();
        let mut clean = vec![0.0; self.frame];
        for frame in whole(self.frame, &mut self.heard).chunks(self.frame) {
            self.canceller
                .process_capture_f32(&[frame], &mut [&mut clean])
                .expect("a frame is as long as the canceller was told");
            cleaned.raw.extend_from_slice(frame);
            cleaned.clean.extend_from_slice(&clean);
        }
        cleaned
    }
}

/// Takes the whole frames of `frame` from the front of `samples`.
fn whole(frame: usize, samples: &mut Vec<f32>) -> Vec<f32> {
    samples.drain(..samples.len() / frame * frame).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn loudness(samples: &[f32]) -> f32 {
        samples.iter().map(|sample| sample * sample).sum::<f32>() / samples.len() as f32
    }

    /// Noise that comes and goes as speech does.
    fn speech(seconds: usize, seed: u64) -> Vec<f32> {
        let mut noise = fastrand::Rng::with_seed(seed);
        (0..seconds * RATE)
            .map(|i| {
                let syllable = (i as f32 / RATE as f32 * 9.0).sin().max(0.0);
                syllable * (noise.f32() - 0.5) * 0.3
            })
            .collect()
    }

    /// Hears `played` 40 ms late at half its loudness, with `said` over it.
    fn over(echo: &mut Echo, played: &[f32], said: &[f32]) -> Vec<f32> {
        let late = RATE / 25;
        let mut heard = vec![0.0; played.len()];
        for (i, sample) in heard.iter_mut().enumerate() {
            let echoed = i.checked_sub(late).map_or(0.0, |at| played[at] / 2.0);
            *sample = echoed + said.get(i).copied().unwrap_or_default();
        }
        let mut clean = Vec::new();
        // Neither comes in whole frames.
        for (played, heard) in played.chunks(250).zip(heard.chunks(250)) {
            echo.play(played);
            clean.extend(echo.hear(heard).clean);
        }
        clean
    }

    #[test]
    fn what_the_speakers_play_is_taken_out() {
        let played = speech(6, 1);
        let clean = over(&mut Echo::default(), &played, &[]);
        let learned = 4 * RATE;
        assert!(loudness(&clean[learned..]) < loudness(&played[learned..]) / 1000.0);
    }

    #[test]
    fn a_call_s_samples_are_cleaned_too() {
        let played = speech(9, 1);
        let clean = over(&mut Echo::at(24_000), &played, &[]);
        let learned = 6 * RATE;
        assert!(loudness(&clean[learned..]) < loudness(&played[learned..]) / 1000.0);
    }

    #[test]
    fn a_voice_over_them_stays() {
        let played = speech(6, 1);
        let mut said = vec![0.0; 4 * RATE];
        said.extend(speech(2, 2));
        let clean = over(&mut Echo::default(), &played, &said);
        assert!(loudness(&clean[4 * RATE..]) > loudness(&said[4 * RATE..]) / 10.0);
    }

    #[test]
    fn with_nothing_playing_all_is_kept() {
        let said = speech(2, 2);
        let cleaned = Echo::default().hear(&said);
        assert_eq!(cleaned.raw, said);
        assert!(loudness(&cleaned.clean) > loudness(&said) / 2.0);
    }
}
