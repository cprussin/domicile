//! Superwhisper's S1-mini, which writes dictated text as it would be typed.

use std::fs::File;
use std::path::Path;

use candle_core::quantized::gguf_file::Content;
use candle_core::quantized::tokenizer::TokenizerFromGguf;
use domicile_speech_files::S1_MINI_WEIGHTS;
use thiserror::Error;
use tokenizers::Tokenizer;

use crate::answer::answer;
use crate::qwen3::{Context, Qwen3};

/// What the model was trained to be asked with. Another wording does worse.
const BEFORE: &str = "<|im_start|>system\nYou are a text normalizer for speech-to-text transcripts. The input begins with a control line specifying the styling, structure, and context settings; clean the transcript to match those settings and output only the cleaned text.<|im_end|>\n<|im_start|>user\n[Styling: semi-formal] [Structure: prose] [Context: general]\n";
const AFTER: &str = "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n";
const END: &str = "<|im_end|>";

/// Tokens an answer can have beyond the text's own: a number can be written in
/// more of them than it is said in.
const SPARE: usize = 16;

/// The model, ready to tidy.
pub struct S1Mini {
    model: Qwen3,
    tokenizer: Tokenizer,
    /// [`BEFORE`], read.
    asked: Context,
    after: Vec<u32>,
    end: u32,
}

/// Why the model could not be read or run.
#[derive(Debug, Error)]
pub enum Broken {
    #[error("the tidying model could not be opened: {0}")]
    File(#[from] std::io::Error),
    #[error("the tidying model failed: {0}")]
    Model(#[from] candle_core::Error),
    #[error("the tidying model's vocabulary: {0}")]
    Vocabulary(#[from] tokenizers::Error),
    #[error("the tidying model has no {END}")]
    NoEnd,
}

impl S1Mini {
    /// Reads the model from `directory`.
    pub fn load(directory: &Path) -> Result<Self, Broken> {
        let mut file = File::open(directory.join(S1_MINI_WEIGHTS.name))?;
        let content = Content::read(&mut file)?;
        let mut tokenizer = Tokenizer::from_gguf(&content)?;
        let before = tokens(&tokenizer, BEFORE)?;
        let after = tokens(&tokenizer, AFTER)?;
        let end = tokenizer.token_to_id(END).ok_or(Broken::NoEnd)?;
        // From here on, `<|im_end|>` in a text is text.
        tokenizer.set_encode_special_tokens(true);
        let model = Qwen3::read(&content, &mut file)?;
        let mut asked = Context::default();
        model.next(&mut asked, &before)?;
        Ok(Self {
            model,
            tokenizer,
            asked,
            after,
            end,
        })
    }

    /// `said`, tidied.
    pub fn tidy(&self, said: &str) -> Result<String, Broken> {
        let said = tokens(&self.tokenizer, said)?;
        let most = said.len() + SPARE;
        let mut context = self.asked.clone();
        let question = [said.as_slice(), self.after.as_slice()].concat();
        let written = answer(&question, self.end, most, |tokens| {
            self.model.next(&mut context, tokens)
        })?;
        Ok(self.tokenizer.decode(&written, true)?.trim().to_string())
    }
}

fn tokens(tokenizer: &Tokenizer, text: &str) -> Result<Vec<u32>, Broken> {
    Ok(tokenizer.encode(text, false)?.get_ids().to_vec())
}
