//! One dictation, from the microphone's first samples to its text: what each
//! thing that happens leads to. `main` carries the acts out.

use crate::level::{Meter, RATE};
use crate::message::{Command, Message};
use crate::pieces::Pieces;

/// A recording this short is a slip of the finger.
const SLIP: usize = RATE * 2 / 5;

/// The model makes words up for a silence shorter than this. Given a longer
/// one it says nothing.
const TRUSTED_SILENCE: usize = RATE * 3 / 2;

/// The microphone turns itself off after this long, as if told to stop, in case
/// whoever is to say so never does.
const LONGEST: usize = 5 * 60 * RATE;

/// What was said so far is transcribed again each time this much more is heard.
const PREVIEW_EVERY: usize = RATE;

/// Something that happened.
#[derive(Debug, Clone, PartialEq)]
pub enum Event {
    /// The microphone heard samples.
    Heard(Vec<f32>),
    /// The microphone is off, and why if it was not asked to be.
    MicrophoneOff(Option<String>),
    /// Whoever started the program said a command, or closed its stdin, which
    /// is [`Command::Cancel`].
    Told(Command),
    /// A piece was transcribed, in the order they were given.
    Transcribed(Result<String, String>),
    /// What was heard since the last piece was transcribed.
    Previewed(Result<String, String>),
}

/// Something to do.
#[derive(Debug, Clone, PartialEq)]
pub enum Act {
    Say(Message),
    TurnMicrophoneOff,
    Transcribe(Vec<f32>),
    /// Transcribe what was heard since the last piece, which goes on.
    Preview(Vec<f32>),
    /// Exit: with why it failed, if it did.
    Exit(Result<(), String>),
}

/// A dictation in progress.
#[derive(Default)]
pub struct Listening {
    meter: Meter,
    pieces: Pieces,
    heard: usize,
    stopping: bool,
    microphone_off: bool,
    /// Pieces given to transcribe and not yet back.
    waiting: usize,
    texts: Vec<String>,
    /// Whether a preview was given to transcribe and is not yet back.
    previewing: bool,
    /// How much was heard by the last preview.
    previewed: usize,
    /// Whether anything but silence was heard since the last preview.
    loud: bool,
}

impl Listening {
    /// What `event` leads to, in order.
    pub fn on(&mut self, event: Event) -> Vec<Act> {
        match event {
            Event::Heard(samples) => self.heard(&samples),
            Event::MicrophoneOff(Some(why)) => vec![Act::Exit(Err(why))],
            Event::MicrophoneOff(None) => self.finish(),
            Event::Told(Command::Stop) => vec![self.stop()],
            Event::Told(Command::Cancel) => vec![Act::TurnMicrophoneOff, Act::Exit(Ok(()))],
            Event::Transcribed(Ok(text)) => {
                self.waiting -= 1;
                self.texts.push(text);
                let mut acts = self.text_once_done();
                acts.extend(self.preview());
                acts
            }
            Event::Previewed(Ok(text)) => self.previewed(&text),
            Event::Transcribed(Err(why)) | Event::Previewed(Err(why)) => {
                vec![Act::TurnMicrophoneOff, Act::Exit(Err(why))]
            }
        }
    }

    fn heard(&mut self, samples: &[f32]) -> Vec<Act> {
        let mut acts = Vec::new();
        if self.heard == 0 {
            acts.push(Act::Say(Message::Listening));
        }
        self.heard += samples.len();
        for level in self.meter.hear(samples) {
            self.loud |= level > 0.0;
            if !self.stopping {
                acts.push(Act::Say(Message::Level { level }));
            }
        }
        if let Some(piece) = self.pieces.hear(samples) {
            acts.push(self.transcribe(piece));
        }
        if self.heard >= LONGEST && !self.stopping {
            acts.push(self.stop());
        }
        acts.extend(self.preview());
        acts
    }

    /// Transcribes what was heard since the last piece, once enough more was.
    /// One at a time, and after the pieces, so a slow computer only previews
    /// less often.
    fn preview(&mut self) -> Option<Act> {
        let so_far = self.pieces.so_far();
        let is_due = !self.stopping
            && !self.previewing
            && self.waiting == 0
            && self.loud
            && so_far.len() >= PREVIEW_EVERY
            && self.heard - self.previewed >= PREVIEW_EVERY;
        is_due.then(|| {
            self.previewing = true;
            self.previewed = self.heard;
            self.loud = false;
            Act::Preview(so_far.to_vec())
        })
    }

    fn previewed(&mut self, text: &str) -> Vec<Act> {
        self.previewing = false;
        if self.stopping {
            return Vec::new();
        }
        let mut acts = vec![Act::Say(Message::Partial {
            text: self.said_with(text),
        })];
        acts.extend(self.preview());
        acts
    }

    fn stop(&mut self) -> Act {
        self.stopping = true;
        Act::TurnMicrophoneOff
    }

    /// Ends the recording. A microphone that turned off by itself is a failure
    /// only if nothing was said by then.
    fn finish(&mut self) -> Vec<Act> {
        let rest = self.rest();
        let is_nothing_said = rest.is_none() && self.waiting == 0 && self.texts.is_empty();
        if is_nothing_said && !self.stopping {
            return vec![Act::Exit(Err("the microphone turned off by itself".into()))];
        }
        self.stopping = true;
        self.microphone_off = true;
        let mut acts = vec![Act::Say(Message::Transcribing)];
        acts.extend(rest.map(|rest| self.transcribe(rest)));
        acts.extend(self.text_once_done());
        acts
    }

    /// The recording since the last piece, if the model can be trusted with it.
    fn rest(&mut self) -> Option<Vec<f32>> {
        let rest = std::mem::take(&mut self.pieces).finish();
        let is_loud = Meter::default()
            .hear(&rest)
            .iter()
            .any(|level| *level > 0.0);
        (self.heard >= SLIP && (is_loud || rest.len() >= TRUSTED_SILENCE)).then_some(rest)
    }

    fn transcribe(&mut self, piece: Vec<f32>) -> Act {
        self.waiting += 1;
        Act::Transcribe(piece)
    }

    fn text_once_done(&self) -> Vec<Act> {
        if !self.microphone_off || self.waiting > 0 {
            return Vec::new();
        }
        vec![
            Act::Say(Message::Text {
                text: self.said_with(""),
            }),
            Act::Exit(Ok(())),
        ]
    }

    /// The pieces' texts and then `rest`.
    fn said_with(&self, rest: &str) -> String {
        let said: Vec<&str> = self
            .texts
            .iter()
            .map(String::as_str)
            .chain([rest])
            .filter(|text| !text.is_empty())
            .collect();
        said.join(" ")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn speech(seconds: f32) -> Vec<f32> {
        (0..(seconds * RATE as f32) as usize)
            .map(|i| 0.2 * (i as f32 * 0.3).sin())
            .collect()
    }

    /// The acts but the levels and the previews.
    fn acts(listening: &mut Listening, event: Event) -> Vec<Act> {
        listening
            .on(event)
            .into_iter()
            .filter(|act| !matches!(act, Act::Say(Message::Level { .. }) | Act::Preview(_)))
            .collect()
    }

    fn text(text: &str) -> Act {
        Act::Say(Message::Text { text: text.into() })
    }

    #[test]
    fn a_dictation_says_its_text_once_the_microphone_is_off() {
        let mut listening = Listening::default();
        assert_eq!(
            acts(&mut listening, Event::Heard(speech(1.0))),
            vec![Act::Say(Message::Listening)]
        );
        assert_eq!(
            acts(&mut listening, Event::Told(Command::Stop)),
            vec![Act::TurnMicrophoneOff]
        );
        // What the microphone had already heard still counts.
        assert_eq!(acts(&mut listening, Event::Heard(speech(0.5))), vec![]);
        assert_eq!(
            acts(&mut listening, Event::MicrophoneOff(None)),
            vec![
                Act::Say(Message::Transcribing),
                Act::Transcribe([speech(1.0), speech(0.5)].concat())
            ]
        );
        assert_eq!(
            acts(&mut listening, Event::Transcribed(Ok("Hi.".into()))),
            vec![text("Hi."), Act::Exit(Ok(()))]
        );
    }

    #[test]
    fn the_level_is_said_while_it_listens() {
        let said = Listening::default().on(Event::Heard(speech(1.0)));
        let levels = said
            .iter()
            .filter(|act| matches!(act, Act::Say(Message::Level { level }) if *level > 0.0))
            .count();
        assert_eq!(levels, 15);
    }

    #[test]
    fn a_long_dictation_is_transcribed_while_it_goes_on_and_joined() {
        let mut listening = Listening::default();
        let first = acts(&mut listening, Event::Heard(speech(21.0)));
        assert!(matches!(
            first.as_slice(),
            [Act::Say(Message::Listening), Act::Transcribe(_)]
        ));
        listening.on(Event::Told(Command::Stop));
        listening.on(Event::MicrophoneOff(None));
        assert_eq!(
            acts(&mut listening, Event::Transcribed(Ok("One.".into()))),
            vec![]
        );
        assert_eq!(
            acts(&mut listening, Event::Transcribed(Ok("Two.".into()))),
            vec![text("One. Two."), Act::Exit(Ok(()))]
        );
    }

    #[test]
    fn a_pause_left_after_a_split_is_nothing_said() {
        for (after, is_said) in [(vec![0.0; RATE * 6 / 5], false), (speech(1.2), true)] {
            let mut listening = Listening::default();
            listening.on(Event::Heard(speech(18.8)));
            // The split is in this pause, and what follows it is the rest.
            let split = acts(
                &mut listening,
                Event::Heard([vec![0.0; RATE * 3 / 10], after].concat()),
            );
            assert!(matches!(split.as_slice(), [Act::Transcribe(_)]));
            listening.on(Event::Told(Command::Stop));
            let last = acts(&mut listening, Event::MicrophoneOff(None));
            assert_eq!(last[0], Act::Say(Message::Transcribing));
            assert_eq!(last.len() == 2, is_said, "{}", last.len());
            assert!(!last.contains(&Act::Exit(Ok(()))));
        }
    }

    #[test]
    fn a_microphone_that_goes_away_leaves_what_was_said() {
        let mut listening = Listening::default();
        listening.on(Event::Heard(speech(2.0)));
        assert_eq!(
            acts(&mut listening, Event::MicrophoneOff(None)),
            vec![
                Act::Say(Message::Transcribing),
                Act::Transcribe(speech(2.0))
            ]
        );
        assert_eq!(
            acts(&mut listening, Event::Transcribed(Ok("Hi.".into()))),
            vec![text("Hi."), Act::Exit(Ok(()))]
        );
    }

    #[test]
    fn a_microphone_nobody_turns_off_turns_itself_off_and_what_it_heard_is_kept() {
        let mut listening = Listening::default();
        for _ in 0..299 {
            let heard = acts(&mut listening, Event::Heard(speech(1.0)));
            assert!(!heard.contains(&Act::TurnMicrophoneOff));
        }
        assert!(acts(&mut listening, Event::Heard(speech(1.0))).contains(&Act::TurnMicrophoneOff));
        // Once is enough, whatever it had already heard.
        let after = acts(&mut listening, Event::Heard(speech(1.0)));
        assert!(!after.contains(&Act::TurnMicrophoneOff));
        assert!(matches!(
            acts(&mut listening, Event::MicrophoneOff(None)).as_slice(),
            [Act::Say(Message::Transcribing), Act::Transcribe(_)]
        ));
    }

    #[test]
    fn a_slip_and_a_short_silence_are_nothing_said() {
        for heard in [speech(0.3), vec![0.0; RATE]] {
            let mut listening = Listening::default();
            listening.on(Event::Heard(heard));
            listening.on(Event::Told(Command::Stop));
            assert_eq!(
                acts(&mut listening, Event::MicrophoneOff(None)),
                vec![Act::Say(Message::Transcribing), text(""), Act::Exit(Ok(()))]
            );
        }
    }

    #[test]
    fn a_quiet_microphone_is_still_transcribed() {
        let quiet = vec![0.0001; 2 * RATE];
        let mut listening = Listening::default();
        listening.on(Event::Heard(quiet.clone()));
        listening.on(Event::Told(Command::Stop));
        assert_eq!(
            acts(&mut listening, Event::MicrophoneOff(None)),
            vec![Act::Say(Message::Transcribing), Act::Transcribe(quiet)]
        );
    }

    #[test]
    fn a_cancel_says_nothing_before_or_after_the_stop() {
        let mut listening = Listening::default();
        listening.on(Event::Heard(speech(1.0)));
        assert_eq!(
            listening.on(Event::Told(Command::Cancel)),
            vec![Act::TurnMicrophoneOff, Act::Exit(Ok(()))]
        );

        let mut stopped = Listening::default();
        stopped.on(Event::Heard(speech(1.0)));
        stopped.on(Event::Told(Command::Stop));
        stopped.on(Event::MicrophoneOff(None));
        assert_eq!(
            stopped.on(Event::Told(Command::Cancel)),
            vec![Act::TurnMicrophoneOff, Act::Exit(Ok(()))]
        );
    }

    #[test]
    fn a_microphone_that_fails_and_a_model_that_fails_end_it() {
        let mut listening = Listening::default();
        assert_eq!(
            listening.on(Event::MicrophoneOff(Some("no server".into()))),
            vec![Act::Exit(Err("no server".into()))]
        );
        // One that goes away with nothing said has nothing to keep.
        for heard in [vec![], speech(0.3), vec![0.0; RATE]] {
            let mut listening = Listening::default();
            listening.on(Event::Heard(heard));
            assert_eq!(
                listening.on(Event::MicrophoneOff(None)),
                vec![Act::Exit(Err("the microphone turned off by itself".into()))]
            );
        }
        let mut listening = Listening::default();
        assert_eq!(
            listening.on(Event::Transcribed(Err("no model".into()))),
            vec![Act::TurnMicrophoneOff, Act::Exit(Err("no model".into()))]
        );
    }

    /// How many seconds each preview `event` leads to is of.
    fn previews(listening: &mut Listening, event: Event) -> Vec<f32> {
        listening
            .on(event)
            .into_iter()
            .filter_map(|act| match act {
                Act::Preview(sound) => Some(sound.len() as f32 / RATE as f32),
                _ => None,
            })
            .collect()
    }

    fn partial(text: &str) -> Act {
        Act::Say(Message::Partial { text: text.into() })
    }

    #[test]
    fn what_was_said_so_far_is_said_while_it_listens() {
        let mut listening = Listening::default();
        assert_eq!(
            previews(&mut listening, Event::Heard(speech(0.5))),
            Vec::<f32>::new()
        );
        assert_eq!(
            previews(&mut listening, Event::Heard(speech(0.5))),
            vec![1.0]
        );
        // One at a time, however long it takes.
        assert_eq!(
            previews(&mut listening, Event::Heard(speech(2.0))),
            Vec::<f32>::new()
        );
        assert_eq!(
            listening.on(Event::Previewed(Ok("We".into()))),
            vec![
                partial("We"),
                Act::Preview([speech(0.5), speech(0.5), speech(2.0)].concat())
            ]
        );
    }

    #[test]
    fn a_pause_is_not_previewed_again() {
        let mut listening = Listening::default();
        listening.on(Event::Heard(speech(1.0)));
        listening.on(Event::Previewed(Ok("We".into())));
        // The last of the words was in no whole level yet.
        assert_eq!(
            previews(&mut listening, Event::Heard(vec![0.0; RATE])),
            vec![2.0]
        );
        listening.on(Event::Previewed(Ok("We".into())));
        assert_eq!(
            previews(&mut listening, Event::Heard(vec![0.0; 3 * RATE])),
            Vec::<f32>::new()
        );
        assert_eq!(
            previews(&mut listening, Event::Heard(speech(0.5))),
            vec![5.5]
        );
    }

    #[test]
    fn a_preview_follows_the_pieces_before_it() {
        let mut listening = Listening::default();
        listening.on(Event::Heard(speech(21.0)));
        // The piece comes first, and nothing is previewed until it is back.
        assert_eq!(
            previews(&mut listening, Event::Heard(speech(2.0))),
            Vec::<f32>::new()
        );
        assert_eq!(
            previews(&mut listening, Event::Transcribed(Ok("One.".into()))).len(),
            1
        );
        assert_eq!(
            acts(&mut listening, Event::Previewed(Ok("Two".into()))),
            vec![partial("One. Two")]
        );
    }

    #[test]
    fn nothing_is_previewed_once_it_stops() {
        let mut listening = Listening::default();
        listening.on(Event::Heard(speech(1.0)));
        listening.on(Event::Told(Command::Stop));
        assert_eq!(
            acts(&mut listening, Event::Previewed(Ok("We".into()))),
            vec![]
        );
        assert_eq!(acts(&mut listening, Event::Heard(speech(2.0))), vec![]);
    }

    #[test]
    fn a_preview_that_fails_ends_it() {
        let mut listening = Listening::default();
        listening.on(Event::Heard(speech(1.0)));
        assert_eq!(
            listening.on(Event::Previewed(Err("no model".into()))),
            vec![Act::TurnMicrophoneOff, Act::Exit(Err("no model".into()))]
        );
    }
}
