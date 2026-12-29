//! What the networks carry from one run to the next, as `bundle.json` lists
//! it, and the voice, which is where the first run starts.

use rten::Value;
use rten_tensor::Tensor;
use safetensors::SafeTensors;
use serde::Deserialize;
use thiserror::Error;

/// The states of the model's two networks that have any.
#[derive(Deserialize)]
pub struct Bundle {
    #[serde(rename = "flow_lm_state_manifest")]
    pub follower: Vec<State>,
    #[serde(rename = "mimi_state_manifest")]
    pub decoder: Vec<State>,
}

/// One tensor a network is given, and gives back changed.
#[derive(Deserialize)]
pub struct State {
    pub input_name: String,
    pub output_name: String,
    /// The part of the network it belongs to, and which of its states it is.
    module: String,
    key: String,
    shape: Vec<usize>,
    fill: Fill,
    dtype: Kind,
}

/// What a state holds before anything was heard.
#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Fill {
    Nan,
    Zeros,
    Ones,
    /// It has no numbers.
    Empty,
}

#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Kind {
    Float32,
    Int64,
    Bool,
}

/// Why the voice does not fit the model.
#[derive(Debug, Error)]
pub enum Misfit {
    #[error("{0}")]
    Unreadable(#[from] safetensors::SafeTensorError),
    #[error("{0} is not what the model takes")]
    Shape(String),
}

/// `states` before anything was heard.
pub fn silent(states: &[State]) -> Vec<Value> {
    states.iter().map(State::silent).collect()
}

/// `states` after `voice`, a safetensors file, was heard: each layer's memory,
/// which is longer than what it holds, and how much of it that is.
pub fn voiced(states: &[State], voice: &[u8]) -> Result<Vec<Value>, Misfit> {
    let voice = SafeTensors::deserialize(voice)?;
    states
        .iter()
        .map(|state| match state.key.as_str() {
            "cache" => state.remembering(&voice),
            "step" => state.at_the_end_of(&voice),
            _ => Ok(state.silent()),
        })
        .collect()
}

impl State {
    fn silent(&self) -> Value {
        let numbers = self.shape.iter().product();
        match self.dtype {
            Kind::Float32 => {
                let fill = match self.fill {
                    Fill::Nan => f32::NAN,
                    Fill::Ones => 1.0,
                    Fill::Zeros | Fill::Empty => 0.0,
                };
                Tensor::from_data(&self.shape, vec![fill; numbers]).into()
            }
            // `rten` runs both as 32-bit integers.
            Kind::Int64 | Kind::Bool => {
                let fill = i32::from(self.fill == Fill::Ones);
                Tensor::from_data(&self.shape, vec![fill; numbers]).into()
            }
        }
    }

    /// The memory of what `voice` heard, then nothing. Its first axis is keys
    /// and values, and its third is time.
    fn remembering(&self, voice: &SafeTensors) -> Result<Value, Misfit> {
        let name = format!("{}/cache", self.module);
        let heard = voice.tensor(&name)?;
        let [two, one, room, rest @ ..] = self.shape.as_slice() else {
            return Err(Misfit::Shape(name));
        };
        let fits = matches!(heard.shape(), [a, b, time, others @ ..]
            if (a, b) == (two, one) && time <= room && others == rest);
        let (numbers, loose) = heard.data().as_chunks();
        if !fits || !loose.is_empty() {
            return Err(Misfit::Shape(name));
        }
        let numbers: Vec<f32> = numbers.iter().copied().map(f32::from_le_bytes).collect();
        let room = one * room * rest.iter().product::<usize>();
        let mut memory = vec![f32::NAN; two * room];
        for (into, from) in memory
            .chunks_mut(room)
            .zip(numbers.chunks(numbers.len() / two))
        {
            into[..from.len()].copy_from_slice(from);
        }
        Ok(Tensor::from_data(&self.shape, memory).into())
    }

    fn at_the_end_of(&self, voice: &SafeTensors) -> Result<Value, Misfit> {
        let name = format!("{}/offset", self.module);
        let step = voice
            .tensor(&name)?
            .data()
            .try_into()
            .ok()
            .and_then(|bytes| i32::try_from(i64::from_le_bytes(bytes)).ok())
            .ok_or(Misfit::Shape(name))?;
        Ok(Tensor::from_data(&self.shape, vec![step]).into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rten_tensor::prelude::*;
    use safetensors::tensor::{Dtype, TensorView};

    fn states() -> Vec<State> {
        serde_json::from_str(
            r#"[
                {"input_name": "state_0", "output_name": "out_0", "module": "a",
                 "key": "cache", "shape": [2, 1, 3, 1, 1], "fill": "nan", "dtype": "float32"},
                {"input_name": "state_1", "output_name": "out_1", "module": "a",
                 "key": "current_end", "shape": [0], "fill": "empty", "dtype": "float32"},
                {"input_name": "state_2", "output_name": "out_2", "module": "a",
                 "key": "step", "shape": [1], "fill": "zeros", "dtype": "int64"},
                {"input_name": "state_3", "output_name": "out_3", "module": "b",
                 "key": "first", "shape": [1], "fill": "ones", "dtype": "bool"}
            ]"#,
        )
        .expect("states")
    }

    fn voice(time: usize) -> Vec<u8> {
        let cache: Vec<u8> = (0..2 * time)
            .flat_map(|number| (number as f32).to_le_bytes())
            .collect();
        let offset = 2_i64.to_le_bytes();
        let cache = TensorView::new(Dtype::F32, vec![2, 1, time, 1, 1], &cache).expect("a tensor");
        let offset = TensorView::new(Dtype::I64, vec![1], &offset).expect("a tensor");
        safetensors::serialize([("a/cache", cache), ("a/offset", offset)], None).expect("a file")
    }

    fn floats(value: Value) -> Vec<f32> {
        Tensor::try_from(value).expect("floats").to_vec()
    }

    fn integers(value: Value) -> Vec<i32> {
        Tensor::try_from(value).expect("integers").to_vec()
    }

    #[test]
    fn a_state_starts_as_the_bundle_says() {
        let [cache, end, step, first] = silent(&states()).try_into().expect("four");
        assert!(floats(cache).iter().all(|number| number.is_nan()));
        assert!(floats(end).is_empty());
        assert_eq!(integers(step), [0]);
        assert_eq!(integers(first), [1]);
    }

    #[test]
    fn a_voice_fills_the_start_of_each_memory() {
        let [cache, _, step, first] = voiced(&states(), &voice(2))
            .expect("it fits")
            .try_into()
            .expect("four");
        let cache = floats(cache);
        assert_eq!(
            (&cache[..2], &cache[3..5]),
            (&[0.0, 1.0][..], &[2.0, 3.0][..])
        );
        assert!(cache[2].is_nan() && cache[5].is_nan());
        assert_eq!(integers(step), [2]);
        assert_eq!(integers(first), [1]);
    }

    #[test]
    fn a_voice_that_does_not_fit_is_an_error() {
        assert!(matches!(
            voiced(&states(), &voice(4)),
            Err(Misfit::Shape(name)) if name == "a/cache"
        ));
        assert!(matches!(
            voiced(&states(), b"not a voice"),
            Err(Misfit::Unreadable(_))
        ));
    }
}
