//! Runs a language model of the Qwen3 kind, from a GGUF file of quantized
//! weights.
//!
//! `candle-transformers` runs these too, in three times the memory: it unpacks
//! the vocabulary's weights and keeps a second, faster copy of the others.

use std::borrow::Cow;
use std::io::{Read, Seek};

use candle_core::quantized::gguf_file::Content;
use candle_core::quantized::{QTensor, QuantizedType};
use candle_core::{Device, Result, Tensor, D};

const CPU: Device = Device::Cpu;

/// The model, ready to read.
pub struct Qwen3 {
    /// Each token's vector.
    vocabulary: QTensor,
    layers: Vec<Layer>,
    norm: Norm,
    /// Scores each token as the next.
    scores: Weights,
    shape: Shape,
}

/// What the model has read. A copy shares its memory, so what follows can be
/// read more than once.
#[derive(Clone, Default)]
pub struct Context(Vec<Attended>);

/// A layer's keys and values, by head and token.
#[derive(Clone)]
struct Attended {
    keys: Tensor,
    values: Tensor,
}

struct Layer {
    attention_norm: Norm,
    queries: Weights,
    queries_norm: Norm,
    keys: Weights,
    keys_norm: Norm,
    values: Weights,
    attended: Weights,
    feed_norm: Norm,
    gate: Weights,
    up: Weights,
    down: Weights,
}

#[derive(Clone, Copy)]
struct Shape {
    heads: usize,
    /// How many heads the keys and values have. Each serves several queries'.
    key_heads: usize,
    /// The size of a head's vector.
    head: usize,
    /// Sets how fast the angles that mark a token's place fall.
    base: f64,
}

impl Qwen3 {
    /// Reads the model from the file `content` heads.
    pub fn read(content: &Content, file: &mut (impl Read + Seek)) -> Result<Self> {
        let number = |name: &str| -> Result<usize> {
            Ok(value(content, &format!("qwen3.{name}"))?.to_u32()? as usize)
        };
        let epsilon = value(content, "qwen3.attention.layer_norm_rms_epsilon")?.to_f32()?;
        let mut tensor = |name: &str| content.tensor(file, &format!("{name}.weight"), &CPU);
        let mut layer = |n: usize| -> Result<Layer> {
            let mut weights = |name: &str| Weights::new(tensor(&format!("blk.{n}.{name}"))?);
            let queries = weights("attn_q")?;
            let keys = weights("attn_k")?;
            let values = weights("attn_v")?;
            let attended = weights("attn_output")?;
            let gate = weights("ffn_gate")?;
            let up = weights("ffn_up")?;
            let down = weights("ffn_down")?;
            let mut norm = |name: &str| Norm::new(&tensor(&format!("blk.{n}.{name}"))?, epsilon);
            Ok(Layer {
                attention_norm: norm("attn_norm")?,
                queries,
                queries_norm: norm("attn_q_norm")?,
                keys,
                keys_norm: norm("attn_k_norm")?,
                values,
                attended,
                feed_norm: norm("ffn_norm")?,
                gate,
                up,
                down,
            })
        };
        let layers = (0..number("block_count")?)
            .map(&mut layer)
            .collect::<Result<_>>()?;
        Ok(Self {
            vocabulary: tensor("token_embd")?,
            layers,
            norm: Norm::new(&tensor("output_norm")?, epsilon)?,
            scores: Weights::new(tensor("output")?)?,
            shape: Shape {
                heads: number("attention.head_count")?,
                key_heads: number("attention.head_count_kv")?,
                head: number("attention.key_length")?,
                base: value(content, "qwen3.rope.freq_base")?.to_f32()?.into(),
            },
        })
    }

    /// Reads `tokens` after what `context` holds, and answers the likeliest
    /// next one.
    pub fn next(&self, context: &mut Context, tokens: &[u32]) -> Result<u32> {
        let read = match context.0.first() {
            Some(layer) => layer.keys.dim(1)?,
            None => 0,
        };
        let places = Places::new(self.shape, read, tokens.len())?;
        let mut before = std::mem::take(&mut context.0).into_iter();
        let mut state = self.vocabulary.embedding(&Tensor::new(tokens, &CPU)?)?;
        for layer in &self.layers {
            let (next, attended) = layer.read(self.shape, &places, before.next(), &state)?;
            state = next;
            context.0.push(attended);
        }
        let last = state.narrow(0, tokens.len() - 1, 1)?;
        self.scores
            .times(&self.norm.apply(&last)?)?
            .argmax(D::Minus1)?
            .squeeze(0)?
            .to_scalar()
    }
}

impl Layer {
    /// What follows `state`, a vector for each token, and what the layer
    /// attends to next time.
    fn read(
        &self,
        shape: Shape,
        places: &Places,
        before: Option<Attended>,
        state: &Tensor,
    ) -> Result<(Tensor, Attended)> {
        let normed = self.attention_norm.apply(state)?;
        let queries = shape.split(&self.queries.times(&normed)?, shape.heads)?;
        let keys = shape.split(&self.keys.times(&normed)?, shape.key_heads)?;
        let attended = Attended {
            keys: places.turn(&self.keys_norm.apply(&keys)?)?,
            values: shape.split(&self.values.times(&normed)?, shape.key_heads)?,
        }
        .after(before)?;
        let queries = places.turn(&self.queries_norm.apply(&queries)?)?;
        let heard = attended.answer(shape, places, &queries)?;
        let state = (state + self.attended.times(&heard)?)?;

        let normed = self.feed_norm.apply(&state)?;
        let gated = (self.gate.times(&normed)?.silu()? * self.up.times(&normed)?)?;
        Ok(((&state + self.down.times(&gated)?)?, attended))
    }
}

impl Attended {
    fn after(self, before: Option<Attended>) -> Result<Self> {
        match before {
            Some(before) => Ok(Self {
                keys: Tensor::cat(&[before.keys, self.keys], 1)?,
                values: Tensor::cat(&[before.values, self.values], 1)?,
            }),
            None => Ok(self),
        }
    }

    /// The values each of `queries` asks for, mixed, by token.
    fn answer(&self, shape: Shape, places: &Places, queries: &Tensor) -> Result<Tensor> {
        let Shape {
            heads,
            key_heads,
            head,
            ..
        } = shape;
        let (_, tokens, _) = queries.dims3()?;
        let all = self.keys.dim(1)?;
        // The queries that share a head of keys are one matrix.
        let shared = heads / key_heads * tokens;
        let scores = queries
            .reshape((key_heads, shared, head))?
            .matmul(&self.keys.transpose(1, 2)?)?;
        let shares = softmax(
            &(scores / (head as f64).sqrt())?
                .reshape((heads, tokens, all))?
                .broadcast_add(&places.earlier)?,
        )?;
        shares
            .reshape((key_heads, shared, all))?
            .matmul(&self.values)?
            .reshape((heads, tokens, head))?
            .transpose(0, 1)?
            .reshape((tokens, heads * head))
    }
}

impl Shape {
    /// `state`'s vectors split between `heads`, by head and then token.
    fn split(self, state: &Tensor, heads: usize) -> Result<Tensor> {
        let tokens = state.dim(0)?;
        state
            .reshape((tokens, heads, self.head))?
            .transpose(0, 1)?
            .contiguous()
    }
}

/// Where the tokens being read are among those before them.
struct Places {
    sines: Tensor,
    cosines: Tensor,
    /// Added to a token's scores of the others: no token hears a later one.
    earlier: Tensor,
}

impl Places {
    fn new(shape: Shape, read: usize, tokens: usize) -> Result<Self> {
        let half = shape.head / 2;
        let all = read + tokens;
        let angles: Vec<f32> = (read..all)
            .flat_map(|place| {
                (0..half)
                    .map(move |n| (place as f64 / shape.base.powf(n as f64 / half as f64)) as f32)
            })
            .collect();
        let angles = Tensor::from_vec(angles, (tokens, half), &CPU)?;
        let earlier: Vec<f32> = (read..all)
            .flat_map(|place| {
                (0..all).map(move |other| {
                    if other > place {
                        f32::NEG_INFINITY
                    } else {
                        0.0
                    }
                })
            })
            .collect();
        Ok(Self {
            sines: angles.sin()?,
            cosines: angles.cos()?,
            earlier: Tensor::from_vec(earlier, (tokens, all), &CPU)?,
        })
    }

    /// Marks each vector of `state` with its token's place, by turning it.
    fn turn(&self, state: &Tensor) -> Result<Tensor> {
        let halves = state.chunk(2, D::Minus1)?;
        let (x, y) = (&halves[0], &halves[1]);
        let turned = [
            (x.broadcast_mul(&self.cosines)? - y.broadcast_mul(&self.sines)?)?,
            (x.broadcast_mul(&self.sines)? + y.broadcast_mul(&self.cosines)?)?,
        ];
        Tensor::cat(&turned, D::Minus1)
    }
}

/// Scales vectors to one length, and then each of their numbers.
struct Norm {
    scale: Tensor,
    epsilon: f64,
}

impl Norm {
    fn new(scale: &QTensor, epsilon: f32) -> Result<Self> {
        Ok(Self {
            scale: scale.dequantize(&CPU)?,
            epsilon: epsilon.into(),
        })
    }

    fn apply(&self, state: &Tensor) -> Result<Tensor> {
        let length = (state.sqr()?.mean_keepdim(D::Minus1)? + self.epsilon)?.sqrt()?;
        state.broadcast_div(&length)?.broadcast_mul(&self.scale)
    }
}

/// A quantized matrix. `QMatMul` is one too, but keeps a second copy, which
/// is faster and more than twice as big.
struct Weights {
    blocks: Box<dyn QuantizedType>,
    from: usize,
    to: usize,
}

impl Weights {
    fn new(matrix: QTensor) -> Result<Self> {
        let (to, from) = matrix.shape().dims2()?;
        let blocks = matrix.dtype().from_data(Cow::Borrowed(&matrix.data()?));
        Ok(Self { blocks, from, to })
    }

    fn times(&self, state: &Tensor) -> Result<Tensor> {
        let tokens = state.dim(0)?;
        let state = state.flatten_all()?.to_vec1::<f32>()?;
        let mut product = vec![0.0; tokens * self.to];
        self.blocks
            .matmul_t((tokens, self.from, self.to), &state, &mut product)?;
        Tensor::from_vec(product, (tokens, self.to), &CPU)
    }
}

/// `scores` as shares of a whole.
fn softmax(scores: &Tensor) -> Result<Tensor> {
    let highest = scores.max_keepdim(D::Minus1)?;
    let powers = scores.broadcast_sub(&highest)?.exp()?;
    powers.broadcast_div(&powers.sum_keepdim(D::Minus1)?)
}

fn value<'a>(
    content: &'a Content,
    name: &str,
) -> Result<&'a candle_core::quantized::gguf_file::Value> {
    content
        .metadata
        .get(name)
        .ok_or_else(|| candle_core::Error::Msg(format!("the model says no {name}")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use candle_core::quantized::gguf_file::{write, Value};
    use candle_core::quantized::GgmlDType;
    use std::io::Cursor;

    const VOCABULARY: usize = 40;
    const WIDTH: usize = 32;

    /// A small model whose weights are noise.
    fn small() -> Qwen3 {
        let matrix = |name: &str, to: usize, from: usize| {
            let seed = name.bytes().map(f32::from).sum::<f32>();
            let noise = Tensor::arange(0f32, (to * from) as f32, &CPU)
                .and_then(|n| (n * 12.9898)? + f64::from(seed))
                .and_then(|n| n.sin()?.reshape((to, from)))
                .and_then(|n| QTensor::quantize(&n, GgmlDType::Q8_0))
                .expect("a matrix");
            (format!("{name}.weight"), noise)
        };
        let ones = |name: &str, size: usize| {
            let ones = Tensor::ones(size, candle_core::DType::F32, &CPU)
                .and_then(|n| QTensor::quantize(&n, GgmlDType::F32))
                .expect("a scale");
            (format!("{name}.weight"), ones)
        };
        let mut tensors = vec![
            matrix("token_embd", VOCABULARY, WIDTH),
            matrix("output", VOCABULARY, WIDTH),
            ones("output_norm", WIDTH),
        ];
        for n in 0..2 {
            let name = |part: &str| format!("blk.{n}.{part}");
            tensors.extend([
                matrix(&name("attn_q"), 32, WIDTH),
                matrix(&name("attn_k"), 16, WIDTH),
                matrix(&name("attn_v"), 16, WIDTH),
                matrix(&name("attn_output"), WIDTH, 32),
                matrix(&name("ffn_gate"), 64, WIDTH),
                matrix(&name("ffn_up"), 64, WIDTH),
                matrix(&name("ffn_down"), WIDTH, 64),
                ones(&name("attn_norm"), WIDTH),
                ones(&name("ffn_norm"), WIDTH),
                ones(&name("attn_q_norm"), 8),
                ones(&name("attn_k_norm"), 8),
            ]);
        }
        let values = [
            ("qwen3.block_count", Value::U32(2)),
            ("qwen3.attention.head_count", Value::U32(4)),
            ("qwen3.attention.head_count_kv", Value::U32(2)),
            ("qwen3.attention.key_length", Value::U32(8)),
            (
                "qwen3.attention.layer_norm_rms_epsilon",
                Value::F32(0.000_001),
            ),
            ("qwen3.rope.freq_base", Value::F32(10_000.0)),
        ];
        let values: Vec<_> = values.iter().map(|(name, value)| (*name, value)).collect();
        let tensors: Vec<_> = tensors.iter().map(|(name, t)| (name.as_str(), t)).collect();
        let mut file = Cursor::new(Vec::new());
        write(&mut file, &values, &tensors).expect("the model is written");
        file.set_position(0);
        let content = Content::read(&mut file).expect("a head");
        Qwen3::read(&content, &mut file).expect("a model")
    }

    #[test]
    fn it_reads_the_same_at_once_and_piece_by_piece() {
        let model = small();
        let tokens = [3, 14, 15, 9, 26, 5, 35, 8];
        let at_once = model
            .next(&mut Context::default(), &tokens)
            .expect("a token");
        for split in 1..tokens.len() {
            let mut context = Context::default();
            model.next(&mut context, &tokens[..split]).expect("a token");
            let after = model.next(&mut context, &tokens[split..]);
            assert_eq!(after.expect("a token"), at_once, "split at {split}");
        }
    }

    #[test]
    fn it_goes_on_from_a_context_more_than_once() {
        let model = small();
        let mut context = Context::default();
        model.next(&mut context, &[3, 14, 15]).expect("a token");
        let goes_on = |tokens: &[u32]| model.next(&mut context.clone(), tokens).expect("a token");
        let first = goes_on(&[9, 26]);
        goes_on(&[5, 35, 8]);
        assert_eq!(goes_on(&[9, 26]), first);
    }

    #[test]
    fn the_order_of_tokens_matters() {
        let model = small();
        let after = |tokens: &[u32]| {
            model
                .next(&mut Context::default(), tokens)
                .expect("a token")
        };
        let orders = [
            [3, 14, 15, 9],
            [14, 3, 15, 9],
            [15, 14, 3, 9],
            [3, 15, 14, 9],
        ];
        let answers: std::collections::BTreeSet<_> =
            orders.iter().map(|tokens| after(tokens)).collect();
        assert!(answers.len() > 1, "{answers:?}");
    }
}
