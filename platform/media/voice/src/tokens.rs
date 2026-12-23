//! Splits text into the model's tokens: the pieces of its vocabulary that are
//! together the likeliest, as SentencePiece's unigram model does.

use std::collections::HashMap;

use serde::Deserialize;

/// What the vocabulary writes for a space, and before the first word.
const SPACE: char = '▁';

/// How much less likely than the rarest piece a character the vocabulary
/// lacks is, as SentencePiece has it.
const UNKNOWN_PENALTY: f64 = 10.0;

/// The model's vocabulary.
pub struct Tokens {
    pieces: HashMap<String, Piece>,
    /// The characters in the longest piece.
    longest: usize,
    unknown: f64,
}

#[derive(Clone, Copy)]
struct Piece {
    id: i32,
    /// The logarithm of how likely it is.
    score: f64,
}

/// `tokenizer.json`, as Hugging Face's tokenizers write it.
#[derive(Deserialize)]
struct File {
    model: Unigram,
}

#[derive(Deserialize)]
struct Unigram {
    /// Each piece and its score, at its id.
    vocab: Vec<(String, f64)>,
}

/// The best way found to reach a place in the text.
#[derive(Clone)]
struct Reached {
    score: f64,
    /// Where its last piece starts.
    from: usize,
    ids: Vec<i32>,
}

impl Tokens {
    /// Reads the vocabulary from `tokenizer.json`'s text.
    pub fn read(text: &str) -> Result<Self, serde_json::Error> {
        let File { model } = serde_json::from_str(text)?;
        let longest = model
            .vocab
            .iter()
            .map(|(piece, _)| piece.chars().count())
            .max()
            .unwrap_or(0);
        let rarest = model
            .vocab
            .iter()
            .map(|(_, score)| *score)
            .fold(0.0, f64::min);
        let pieces = (0..)
            .zip(model.vocab)
            .map(|(id, (piece, score))| (piece, Piece { id, score }))
            .collect();
        Ok(Self {
            pieces,
            longest,
            unknown: rarest - UNKNOWN_PENALTY,
        })
    }

    /// The ids of `text`'s tokens.
    pub fn of(&self, text: &str) -> Vec<i32> {
        let written: Vec<char> = format!("{SPACE}{}", text.replace(' ', &SPACE.to_string()))
            .chars()
            .collect();
        let mut best: Vec<Option<Reached>> = vec![None; written.len() + 1];
        best[0] = Some(Reached {
            score: 0.0,
            from: 0,
            ids: Vec::new(),
        });
        for from in 0..written.len() {
            let before = best[from]
                .as_ref()
                .map(|reached| reached.score)
                .expect("each character can be spelled, so each place is reached");
            for to in from + 1..=written.len().min(from + self.longest.max(1)) {
                let piece: String = written[from..to].iter().collect();
                let spelled = match self.pieces.get(&piece) {
                    Some(piece) => Some((piece.score, vec![piece.id])),
                    None if to == from + 1 => Some((self.unknown, self.bytes(&piece))),
                    None => None,
                };
                if let Some((score, ids)) = spelled {
                    let score = before + score;
                    if best[to].as_ref().is_none_or(|known| score > known.score) {
                        best[to] = Some(Reached { score, from, ids });
                    }
                }
            }
        }
        let mut pieces = Vec::new();
        let mut at = written.len();
        while at > 0 {
            let Reached { from, ids, .. } = best[at].take().expect("the end was reached");
            pieces.push(ids);
            at = from;
        }
        pieces.into_iter().rev().flatten().collect()
    }

    /// A character the vocabulary lacks, as its bytes' own tokens.
    fn bytes(&self, character: &str) -> Vec<i32> {
        character
            .bytes()
            .filter_map(|byte| self.pieces.get(&format!("<0x{byte:02X}>")))
            .map(|piece| piece.id)
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vocabulary() -> Tokens {
        Tokens::read(
            r#"{"model": {"vocab": [
                ["<unk>", 0], ["<0xC3>", 0], ["<0xA9>", 0], ["▁", -3],
                ["▁to", -2], ["▁t", -4], ["o", -4], ["day", -3], ["▁today", -6],
                ["d", -9], ["a", -5], ["y", -5]
            ]}}"#,
        )
        .expect("a vocabulary")
    }

    #[test]
    fn the_likeliest_pieces_spell_it() {
        // "▁to" and "day" are likelier together than "▁today".
        assert_eq!(vocabulary().of("today"), [4, 7]);
        assert_eq!(vocabulary().of("to day"), [4, 3, 7]);
        assert_eq!(vocabulary().of("a"), [3, 10]);
    }

    #[test]
    fn a_character_it_lacks_is_its_bytes() {
        assert_eq!(vocabulary().of("toé"), [4, 1, 2]);
    }

    #[test]
    fn a_character_it_cannot_spell_at_all_is_left_out() {
        assert_eq!(vocabulary().of("to!day"), [4, 7]);
    }
}
