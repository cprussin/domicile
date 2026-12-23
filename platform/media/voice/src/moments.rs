//! Runs the model a moment at a time: each is 80 ms of speech, and is made
//! from the one before.

/// The numbers in a moment.
pub const WIDTH: usize = 32;

/// The moments in a second.
const RATE: f32 = 12.5;

/// How likely the end of the text is, over which it is said.
const ENDS_OVER: f32 = -4.0;

/// How much the voice varies. The model's makers pick this.
const VARIETY: f32 = 0.7;

/// What the model makes of the text and the sound so far.
pub struct Followed<C> {
    /// Steers the next moment.
    pub course: C,
    /// How likely it is that the text has been said.
    pub ends: f32,
}

/// The networks that make a moment.
pub trait Speaker {
    type Course;
    type Error;

    /// Follows the text with `last`, the moment before, or `NaN`s at first.
    fn follow(&mut self, last: &[f32; WIDTH]) -> Result<Followed<Self::Course>, Self::Error>;

    /// Turns `noise` into the next moment.
    fn make(&self, course: Self::Course, noise: [f32; WIDTH]) -> Result<[f32; WIDTH], Self::Error>;
}

/// Makes the moments of a text of `words` words and `tokens` tokens. `each`
/// takes one, and answers whether to go on.
pub fn moments<S: Speaker>(
    speaker: &mut S,
    words: usize,
    tokens: usize,
    noise: &mut impl FnMut() -> f32,
    mut each: impl FnMut([f32; WIDTH]) -> bool,
) -> Result<(), S::Error> {
    // The last sound rings out; the model stops a short text early.
    let after = if words <= 4 { 5 } else { 3 };
    let mut last = [f32::NAN; WIDTH];
    let mut ended = None;
    for moment in 0..most(tokens) {
        let Followed { course, ends } = speaker.follow(&last)?;
        if ends > ENDS_OVER {
            ended.get_or_insert(moment);
        }
        if ended.is_some_and(|end| moment >= end + after) {
            break;
        }
        last = speaker.make(course, std::array::from_fn(|_| noise() * VARIETY.sqrt()))?;
        if !each(last) {
            break;
        }
    }
    Ok(())
}

/// The most moments a text of `tokens` tokens takes, at the slowest a person
/// talks, so a model that misses the end stops.
fn most(tokens: usize) -> usize {
    let seconds = tokens as f32 / 3.0 + 2.0;
    (seconds * RATE).ceil() as usize
}

/// A number from the normal distribution, from two of `random`'s, each from 0
/// up to 1.
pub fn normal(mut random: impl FnMut() -> f32) -> f32 {
    let far = (-2.0 * (1.0 - random()).ln()).sqrt();
    far * (std::f32::consts::TAU * random()).cos()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::convert::Infallible;

    /// Ends its text at a moment, and makes each from its number.
    struct Counts {
        ends_at: usize,
        followed: Vec<f32>,
    }

    impl Speaker for Counts {
        type Course = usize;
        type Error = Infallible;

        fn follow(&mut self, last: &[f32; WIDTH]) -> Result<Followed<usize>, Infallible> {
            self.followed.push(last[0]);
            let course = self.followed.len() - 1;
            Ok(Followed {
                course,
                ends: if course == self.ends_at { 0.0 } else { -9.0 },
            })
        }

        fn make(&self, course: usize, _: [f32; WIDTH]) -> Result<[f32; WIDTH], Infallible> {
            Ok([course as f32; WIDTH])
        }
    }

    fn said(ends_at: usize, words: usize, tokens: usize, until: usize) -> (Vec<f32>, Vec<f32>) {
        let mut speaker = Counts {
            ends_at,
            followed: Vec::new(),
        };
        let mut made = Vec::new();
        moments(&mut speaker, words, tokens, &mut || 0.0, |moment| {
            made.push(moment[0]);
            made.len() < until
        })
        .expect("it never fails");
        (made, speaker.followed)
    }

    #[test]
    fn each_moment_follows_the_one_before() {
        let (made, followed) = said(1, 9, 9, usize::MAX);
        assert_eq!(made, [0.0, 1.0, 2.0, 3.0]);
        assert!(followed[0].is_nan());
        assert_eq!(followed[1..], [0.0, 1.0, 2.0, 3.0]);
    }

    #[test]
    fn a_short_text_rings_out_longer() {
        assert_eq!(said(1, 1, 9, usize::MAX).0.len(), 6);
    }

    #[test]
    fn it_stops_at_the_longest_the_text_can_take() {
        assert_eq!(said(usize::MAX, 9, 9, usize::MAX).0.len(), 63);
    }

    #[test]
    fn it_stops_when_nobody_listens() {
        assert_eq!(said(usize::MAX, 9, 9, 2).0.len(), 2);
    }

    #[test]
    fn noise_is_normal() {
        let mut random = fastrand::Rng::with_seed(1);
        let drawn: Vec<f32> = (0..10_000).map(|_| normal(|| random.f32())).collect();
        let mean = drawn.iter().sum::<f32>() / 10_000.0;
        let variance = drawn.iter().map(|n| (n - mean).powi(2)).sum::<f32>() / 10_000.0;
        assert!(mean.abs() < 0.05 && (variance - 1.0).abs() < 0.05);
    }
}
