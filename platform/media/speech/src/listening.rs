//! One dictation, from the microphone's first samples to its text: what each
//! thing that happens leads to. `main` carries the acts out.

use crate::echo::{Cleaned, Echo};
use crate::level::{Meter, RATE};
use crate::message::{Command, Message};
use crate::pieces::Pieces;
use crate::speaker::Speaker;

/// A recording this short is a slip of the finger.
const SLIP: usize = RATE * 2 / 5;

/// The model makes words up for a silence shorter than this. Given a longer
/// one it says nothing.
const TRUSTED_SILENCE: usize = RATE * 3 / 2;

/// The microphone turns itself off after this long, as if told to stop, in case
/// whoever is to say so never does. Waiting for someone to speak has no end.
const LONGEST: usize = 5 * 60 * RATE;

/// How much more is heard before what was said so far is transcribed again.
const GLIMPSED_AFTER: usize = RATE;

/// What is kept from before anyone is known to speak, with `--until-pause`, so
/// the first word is whole. Over the speakers that takes a while to tell.
const LEAD: usize = RATE;

/// How to listen, from the command line.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Manner {
    /// Say what was said so far while the speaker goes on.
    pub live: bool,
    /// Wait for the speaker to begin, however long, and stop once they pause.
    pub until_pause: bool,
}

/// An argument that names no part of a [`Manner`].
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error("{0:?} is not an option: --live or --until-pause")]
pub struct Unknown(pub String);

impl Manner {
    pub fn read(arguments: impl Iterator<Item = String>) -> Result<Manner, Unknown> {
        arguments
            .into_iter()
            .try_fold(Manner::default(), |manner, argument| {
                match argument.as_str() {
                    "--live" => Ok(Manner {
                        live: true,
                        ..manner
                    }),
                    "--until-pause" => Ok(Manner {
                        until_pause: true,
                        ..manner
                    }),
                    _ => Err(Unknown(argument)),
                }
            })
    }
}

/// Something that happened.
#[derive(Debug, Clone, PartialEq)]
pub enum Event {
    /// The microphone heard samples.
    Heard(Vec<f32>),
    /// The speakers played samples.
    Played(Vec<f32>),
    /// The microphone is off, and why if it was not asked to be.
    MicrophoneOff(Option<String>),
    /// Whoever started the program said a command, or closed its stdin, which
    /// is [`Command::Cancel`].
    Told(Command),
    /// A piece was transcribed, in the order they were given.
    Transcribed(Result<String, String>),
    /// What was heard of a piece so far was transcribed.
    Glimpsed(Result<String, String>),
}

/// Something to do.
#[derive(Debug, Clone, PartialEq)]
pub enum Act {
    Say(Message),
    TurnMicrophoneOff,
    /// Get ready to transcribe.
    Load,
    Transcribe(Vec<f32>),
    /// Transcribe this much of a piece, to show.
    Glimpse(Vec<f32>),
    /// Exit: with why it failed, if it did.
    Exit(Result<(), String>),
}

/// A dictation in progress.
#[derive(Default)]
pub struct Listening {
    manner: Manner,
    meter: Meter,
    pieces: Pieces,
    heard: usize,
    stopping: bool,
    microphone_off: bool,
    /// Pieces given to transcribe and not yet back.
    waiting: usize,
    texts: Vec<String>,
    /// Whether a glimpse is being transcribed.
    glimpsing: bool,
    /// How much of the piece the last glimpse had.
    glimpsed: usize,
    speaker: Speaker,
    echo: Echo,
    /// How loud the microphone is with the speakers in it, and the speakers.
    raw: Meter,
    played: Meter,
}

impl Listening {
    pub fn new(manner: Manner) -> Listening {
        Listening {
            manner,
            ..Listening::default()
        }
    }

    /// What `event` leads to, in order.
    pub fn on(&mut self, event: Event) -> Vec<Act> {
        match event {
            Event::Heard(samples) if self.manner.until_pause => {
                let cleaned = self.echo.hear(&samples);
                self.heard(&cleaned)
            }
            Event::Heard(samples) => self.heard(&Cleaned {
                raw: samples.clone(),
                clean: samples,
            }),
            Event::Played(samples) => {
                self.echo.play(&samples);
                for level in self.played.hear(&samples) {
                    self.speaker.play(level);
                }
                Vec::new()
            }
            Event::MicrophoneOff(Some(why)) => vec![Act::Exit(Err(why))],
            Event::MicrophoneOff(None) => self.finish(),
            Event::Told(Command::Stop) => self.stop(),
            Event::Told(Command::Cancel) => vec![Act::TurnMicrophoneOff, Act::Exit(Ok(()))],
            Event::Transcribed(Ok(text)) => {
                self.waiting -= 1;
                self.texts.push(text);
                self.text_once_done()
            }
            Event::Glimpsed(Ok(text)) => {
                self.glimpsing = false;
                match self.stopping {
                    true => Vec::new(),
                    false => vec![Act::Say(Message::Partial {
                        text: self.said(Some(&text)),
                    })],
                }
            }
            Event::Transcribed(Err(why)) | Event::Glimpsed(Err(why)) => {
                vec![Act::TurnMicrophoneOff, Act::Exit(Err(why))]
            }
        }
    }

    /// Turns the microphone off, unless that is under way.
    fn stop(&mut self) -> Vec<Act> {
        match std::mem::replace(&mut self.stopping, true) {
            true => Vec::new(),
            false => vec![Act::TurnMicrophoneOff],
        }
    }

    fn heard(&mut self, Cleaned { raw, clean }: &Cleaned) -> Vec<Act> {
        let mut acts = Vec::new();
        if self.heard == 0 && !clean.is_empty() {
            acts.push(Act::Say(Message::Listening));
            // Someone who waits to be spoken to may wait for hours, and the
            // model takes memory.
            if !self.manner.until_pause {
                acts.push(Act::Load);
            }
        }
        self.heard += clean.len();
        let begun = self.speaker.begun();
        for (raw, level) in self.raw.hear(raw).into_iter().zip(self.meter.hear(clean)) {
            self.speaker.hear(raw, level);
            if !self.stopping {
                acts.push(Act::Say(Message::Level { level }));
            }
        }
        if self.manner.until_pause && !begun && self.speaker.begun() {
            acts.extend([Act::Say(Message::Begun), Act::Load]);
        }
        if let Some(piece) = self.pieces.hear(clean) {
            self.glimpsed = 0;
            acts.push(self.transcribe(piece));
        }
        if self.manner.until_pause && !self.speaker.begun() {
            self.pieces.keep_last(LEAD);
        } else if self.manner.until_pause && self.speaker.paused() {
            acts.extend(self.stop());
        } else {
            acts.extend(self.glimpse());
        }
        if self.heard >= LONGEST && !self.manner.until_pause {
            acts.extend(self.stop());
        }
        acts
    }

    /// Has what was said since the last piece transcribed to show, once there
    /// is enough more of it and nothing else is being transcribed. The more
    /// there is the longer it takes, and what the speaker waits for at the
    /// end waits for it, so a longer piece is glimpsed less often.
    fn glimpse(&mut self) -> Option<Act> {
        let heard = self.pieces.heard();
        let after = self.glimpsed + GLIMPSED_AFTER.max(self.glimpsed / 4);
        let due = self.manner.live
            && !self.stopping
            && !self.glimpsing
            && self.waiting == 0
            && heard.len() >= after.max(TRUSTED_SILENCE)
            && is_loud(heard);
        due.then(|| {
            self.glimpsing = true;
            self.glimpsed = heard.len();
            Act::Glimpse(heard.to_vec())
        })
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
        (self.heard >= SLIP && (is_loud(&rest) || rest.len() >= TRUSTED_SILENCE)).then_some(rest)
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
                text: self.said(None),
            }),
            Act::Exit(Ok(())),
        ]
    }

    /// Every piece's text, and then `rest`.
    fn said(&self, rest: Option<&str>) -> String {
        self.texts
            .iter()
            .map(String::as_str)
            .chain(rest)
            .filter(|text| !text.is_empty())
            .collect::<Vec<_>>()
            .join(" ")
    }
}

/// Whether anything in `samples` rose above room noise.
fn is_loud(samples: &[f32]) -> bool {
    Meter::default()
        .hear(samples)
        .iter()
        .any(|level| *level > 0.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn speech(seconds: f32) -> Vec<f32> {
        (0..(seconds * RATE as f32) as usize)
            .map(|i| 0.2 * (i as f32 * 0.3).sin())
            .collect()
    }

    /// The acts but the levels, and reading the model.
    fn acts(listening: &mut Listening, event: Event) -> Vec<Act> {
        listening
            .on(event)
            .into_iter()
            .filter(|act| !matches!(act, Act::Load | Act::Say(Message::Level { .. })))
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

    fn partial(text: &str) -> Act {
        Act::Say(Message::Partial { text: text.into() })
    }

    #[test]
    fn a_live_dictation_says_what_was_said_so_far() {
        let mut listening = Listening::new(Manner {
            live: true,
            ..Manner::default()
        });
        listening.on(Event::Heard(speech(1.0)));
        assert_eq!(
            acts(&mut listening, Event::Heard(speech(1.0))),
            vec![Act::Glimpse([speech(1.0), speech(1.0)].concat())]
        );
        // One at a time, as the end waits for it.
        assert_eq!(acts(&mut listening, Event::Heard(speech(2.0))), vec![]);
        assert_eq!(
            acts(&mut listening, Event::Glimpsed(Ok("Hi the".into()))),
            vec![partial("Hi the")]
        );
        assert!(matches!(
            acts(&mut listening, Event::Heard(speech(0.1))).as_slice(),
            [Act::Glimpse(_)]
        ));
        // Too late to show.
        listening.on(Event::Told(Command::Stop));
        assert_eq!(
            acts(&mut listening, Event::Glimpsed(Ok("Hi there".into()))),
            vec![]
        );
        listening.on(Event::MicrophoneOff(None));
        assert_eq!(
            acts(&mut listening, Event::Transcribed(Ok("Hi there.".into()))),
            vec![text("Hi there."), Act::Exit(Ok(()))]
        );
    }

    #[test]
    fn a_glimpse_comes_after_the_pieces_before_it() {
        let mut listening = Listening::new(Manner {
            live: true,
            ..Manner::default()
        });
        assert!(matches!(
            acts(&mut listening, Event::Heard(speech(21.0))).as_slice(),
            [Act::Say(Message::Listening), Act::Transcribe(_)]
        ));
        listening.on(Event::Transcribed(Ok("One.".into())));
        assert!(matches!(
            acts(&mut listening, Event::Heard(speech(0.1))).as_slice(),
            [Act::Glimpse(_)]
        ));
        assert_eq!(
            acts(&mut listening, Event::Glimpsed(Ok("Two".into()))),
            vec![partial("One. Two")]
        );
    }

    #[test]
    fn silence_is_not_glimpsed() {
        let mut listening = Listening::new(Manner {
            live: true,
            ..Manner::default()
        });
        assert_eq!(
            acts(&mut listening, Event::Heard(vec![0.0; 3 * RATE])),
            vec![Act::Say(Message::Listening)]
        );
    }

    #[test]
    fn until_a_pause_it_waits_for_words_and_ends_after_them() {
        let mut listening = Listening::new(Manner {
            until_pause: true,
            ..Manner::default()
        });
        // Longer than a dictation may last.
        let silence: Vec<Act> = (0..400)
            .flat_map(|_| acts(&mut listening, Event::Heard(vec![0.0; RATE])))
            .collect();
        assert_eq!(silence, vec![Act::Say(Message::Listening)]);
        assert_eq!(
            acts(&mut listening, Event::Heard(speech(1.0))),
            vec![Act::Say(Message::Begun)]
        );
        // A breath.
        assert_eq!(
            acts(&mut listening, Event::Heard(vec![0.0; RATE / 2])),
            vec![]
        );
        assert_eq!(acts(&mut listening, Event::Heard(speech(1.0))), vec![]);
        assert_eq!(
            acts(&mut listening, Event::Heard(vec![0.0; 2 * RATE])),
            vec![Act::TurnMicrophoneOff]
        );
        // Asked twice, it turns off once.
        assert_eq!(acts(&mut listening, Event::Told(Command::Stop)), vec![]);
        let ended = acts(&mut listening, Event::MicrophoneOff(None));
        let [Act::Say(Message::Transcribing), Act::Transcribe(piece)] = ended.as_slice() else {
            panic!("{} acts", ended.len());
        };
        // A second of the silence before the first word.
        assert_eq!(piece.len(), 11 * RATE / 2);
    }

    #[test]
    fn the_manner_is_read_from_the_command_line() {
        let read = |arguments: &[&str]| Manner::read(arguments.iter().map(ToString::to_string));
        assert_eq!(read(&[]), Ok(Manner::default()));
        assert_eq!(
            read(&["--until-pause", "--live"]),
            Ok(Manner {
                live: true,
                until_pause: true
            })
        );
        assert_eq!(read(&["--now"]), Err(Unknown("--now".into())));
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
}
