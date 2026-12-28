//! Runs Kyutai's Pocket TTS, from the ONNX files KevinAHM exports.

use std::path::Path;

use domicile_speech::model_files::ModelFile;
use rten::{Model, NodeId, RunError, Value, ValueOrView};
use rten_tensor::prelude::*;
use rten_tensor::Tensor;
use thiserror::Error;

use crate::model_files::{BUNDLE, DECODER, FLOW, FOLLOWER, TEXT, TOKENS, VOICE};
use crate::moments::{Followed, Speaker, WIDTH};
use crate::states::{silent, voiced, Bundle, Misfit, State};
use crate::tokens::Tokens;

/// The numbers a token is to the model.
const MEANING: usize = 1024;

/// The model, ready to talk.
pub struct Pocket {
    follower: Model,
    flow: Model,
    text: Model,
    pub tokens: Tokens,
    bundle: Bundle,
    /// The follower's states after it heard the voice.
    voice: Vec<Value>,
}

/// The network that turns moments into sound. Apart, so sound is decoded while
/// the next moments are made.
pub struct Decoder {
    model: Model,
    states: Vec<State>,
}

/// Why the model could not be read or run.
#[derive(Debug, Error)]
pub enum Broken {
    #[error("the voice model's {file} could not be read: {why}")]
    File { file: &'static str, why: String },
    #[error("the voice model has no {0}")]
    Node(String),
    #[error("the voice model failed: {0}")]
    Run(#[from] RunError),
    #[error("the voice: {0}")]
    Voice(#[from] Misfit),
    #[error("the voice model answered another shape than it should: {0}")]
    Shape(String),
}

impl Pocket {
    /// Reads the model from `directory`, but for its [`Decoder`].
    pub fn load(directory: &Path) -> Result<Self, Broken> {
        let tokens = std::fs::read_to_string(directory.join(TOKENS.name))
            .map_err(|why| unread(TOKENS, why))?;
        let voice = std::fs::read(directory.join(VOICE.name)).map_err(|why| unread(VOICE, why))?;
        let bundle = bundle(directory)?;
        Ok(Self {
            follower: network(directory, FOLLOWER)?,
            flow: network(directory, FLOW)?,
            text: network(directory, TEXT)?,
            tokens: Tokens::read(&tokens).map_err(|why| unread(TOKENS, why))?,
            voice: voiced(&bundle.follower, &voice)?,
            bundle,
        })
    }

    /// Reads `tokens`, to be said.
    pub fn read(&self, tokens: &[i32]) -> Result<Reading<'_>, Broken> {
        let [meaning] = run(
            &self.text,
            vec![(
                "token_ids",
                Tensor::from_data(&[1, tokens.len()], tokens.to_vec()).into(),
            )],
            &["embeddings"],
        )?
        .try_into()
        .unwrap_or_else(|_| unreachable!("a model answers each output asked for"));
        let mut reading = Reading {
            pocket: self,
            states: self.voice.clone(),
        };
        reading.step(Tensor::<f32>::zeros(&[1, 0, WIDTH]).into(), meaning)?;
        Ok(reading)
    }
}

/// A text being said.
pub struct Reading<'a> {
    pocket: &'a Pocket,
    states: Vec<Value>,
}

impl Reading<'_> {
    /// Takes `sound` and `meaning` in, answering the course and whether the
    /// text ends.
    fn step(&mut self, sound: Value, meaning: Value) -> Result<(Value, Value), Broken> {
        let pocket = self.pocket;
        let mut answered = carried(
            &pocket.follower,
            vec![("sequence", sound), ("text_embeddings", meaning)],
            &["conditioning", "eos_logit"],
            &pocket.bundle.follower,
            &mut self.states,
        )?
        .into_iter();
        match (answered.next(), answered.next()) {
            (Some(course), Some(ends)) => Ok((course, ends)),
            _ => unreachable!("a model answers each output asked for"),
        }
    }
}

impl Speaker for Reading<'_> {
    type Course = Value;
    type Error = Broken;

    fn follow(&mut self, last: &[f32; WIDTH]) -> Result<Followed<Value>, Broken> {
        let (course, ends) = self.step(
            Tensor::from_data(&[1, 1, WIDTH], last.to_vec()).into(),
            Tensor::<f32>::zeros(&[1, 0, MEANING]).into(),
        )?;
        let [ends] = numbers(ends)?;
        Ok(Followed { course, ends })
    }

    fn make(&self, course: Value, noise: [f32; WIDTH]) -> Result<[f32; WIDTH], Broken> {
        let time = |at: f32| Tensor::from_data(&[1, 1], vec![at]).into();
        let mut answered = run(
            &self.pocket.flow,
            vec![
                ("c", course),
                ("s", time(0.0)),
                ("t", time(1.0)),
                ("x", Tensor::from_data(&[1, WIDTH], noise.to_vec()).into()),
            ],
            &["flow_dir"],
        )?;
        let way: [f32; WIDTH] = numbers(answered.remove(0))?;
        Ok(std::array::from_fn(|at| noise[at] + way[at]))
    }
}

impl Decoder {
    /// Reads the decoder from `directory`.
    pub fn load(directory: &Path) -> Result<Self, Broken> {
        Ok(Self {
            model: network(directory, DECODER)?,
            states: bundle(directory)?.decoder,
        })
    }

    /// What it carries before a text's first moment.
    pub fn fresh(&self) -> Vec<Value> {
        silent(&self.states)
    }

    /// The samples of `moment`, which follows those `carried` came from.
    pub fn decode(
        &self,
        moment: [f32; WIDTH],
        states: &mut Vec<Value>,
    ) -> Result<Vec<f32>, Broken> {
        let mut answered = carried(
            &self.model,
            vec![(
                "latent",
                Tensor::from_data(&[1, 1, WIDTH], moment.to_vec()).into(),
            )],
            &["audio_frame"],
            &self.states,
            states,
        )?;
        let sound = Tensor::<f32>::try_from(answered.remove(0))
            .map_err(|why| Broken::Shape(why.to_string()))?;
        Ok(sound.to_vec())
    }
}

fn network(directory: &Path, file: ModelFile) -> Result<Model, Broken> {
    Model::load_file(directory.join(file.name)).map_err(|why| unread(file, why))
}

fn bundle(directory: &Path) -> Result<Bundle, Broken> {
    let text =
        std::fs::read_to_string(directory.join(BUNDLE.name)).map_err(|why| unread(BUNDLE, why))?;
    serde_json::from_str(&text).map_err(|why| unread(BUNDLE, why))
}

fn unread(file: ModelFile, why: impl std::fmt::Display) -> Broken {
    Broken::File {
        file: file.name,
        why: why.to_string(),
    }
}

/// Runs `model` with `carried`, which `states` names, and leaves there what it
/// is to carry to its next run.
fn carried<'a>(
    model: &Model,
    mut inputs: Vec<(&'a str, Value)>,
    outputs: &[&'a str],
    states: &'a [State],
    carried: &mut Vec<Value>,
) -> Result<Vec<Value>, Broken> {
    let names = states.iter().map(|state| state.input_name.as_str());
    inputs.extend(names.zip(carried.drain(..)));
    let all: Vec<&str> = outputs
        .iter()
        .copied()
        .chain(states.iter().map(|state| state.output_name.as_str()))
        .collect();
    let mut answered = run(model, inputs, &all)?;
    *carried = answered.split_off(outputs.len());
    Ok(answered)
}

/// Runs `model` with its inputs and outputs given by name.
fn run(model: &Model, inputs: Vec<(&str, Value)>, outputs: &[&str]) -> Result<Vec<Value>, Broken> {
    let node = |name: &str| {
        model
            .find_node(name)
            .ok_or_else(|| Broken::Node(name.to_string()))
    };
    let inputs = inputs
        .into_iter()
        .map(|(name, value)| Ok((node(name)?, ValueOrView::Value(value))))
        .collect::<Result<Vec<(NodeId, _)>, Broken>>()?;
    let outputs = outputs
        .iter()
        .map(|name| node(name))
        .collect::<Result<Vec<_>, _>>()?;
    Ok(model.run(inputs, &outputs, None)?)
}

/// The `N` numbers in `value`.
fn numbers<const N: usize>(value: Value) -> Result<[f32; N], Broken> {
    Tensor::<f32>::try_from(value)
        .map_err(|why| Broken::Shape(why.to_string()))?
        .to_vec()
        .try_into()
        .map_err(|numbers: Vec<f32>| Broken::Shape(format!("{} numbers, not {N}", numbers.len())))
}
