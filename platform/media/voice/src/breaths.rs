//! Splits text into what the model says in one go: sentences together up to
//! its limit, and a sentence past it at a comma, or else between words.

/// The most tokens the model takes at once.
const LONGEST: usize = 50;

/// `text` in the pieces it is said in, written as the model reads best.
/// `tokens` counts the tokens of a piece.
pub fn breaths(text: &str, tokens: impl Fn(&str) -> usize) -> Vec<String> {
    let mut breaths: Vec<String> = Vec::new();
    for part in parts(&spoken(text), &tokens) {
        let joined = breaths.last().map(|last| format!("{last} {part}"));
        match joined {
            Some(joined) if tokens(&joined) <= LONGEST => {
                breaths.pop();
                breaths.push(joined);
            }
            _ => breaths.push(part),
        }
    }
    breaths.iter().map(|breath| sentence(breath)).collect()
}

/// `text` in characters the model knows, with single spaces.
fn spoken(text: &str) -> String {
    let known = text
        .replace(['’', '‘'], "'")
        .replace(['“', '”'], "\"")
        .replace('…', ".")
        // An aside is said between commas.
        .replace(" (", ", ")
        .replace(") ", ", ")
        .replace(" — ", ", ")
        .replace(" – ", ", ")
        .replace(['—', '–'], ", ")
        .replace('@', " at ")
        // Marks around words, which are not said.
        .replace(['`', '*', '(', ')'], "")
        .replace(['_', '#', '•', '/'], " ");
    known
        .lines()
        .map(|line| {
            line.trim_start_matches(['-', ' '])
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
        })
        .filter(|line| line.contains(char::is_alphanumeric))
        // A line that ends without a stop, such as a list's, still ends.
        .map(|line| {
            if line.ends_with(char::is_alphanumeric) {
                format!("{line}.")
            } else {
                line
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// `text`'s sentences, each split until it is within the limit.
fn parts(text: &str, tokens: &impl Fn(&str) -> usize) -> Vec<String> {
    after(text, &['.', '!', '?'])
        .into_iter()
        .flat_map(|sentence| {
            if tokens(&sentence) <= LONGEST {
                vec![sentence]
            } else {
                after(&sentence, &[',', ';', ':'])
                    .into_iter()
                    .flat_map(|clause| {
                        if tokens(&clause) <= LONGEST {
                            vec![clause]
                        } else {
                            clause.split(' ').map(str::to_string).collect()
                        }
                    })
                    .collect()
            }
        })
        .collect()
}

/// `text` split at each space that follows one of `marks`.
fn after(text: &str, marks: &[char]) -> Vec<String> {
    let mut parts: Vec<String> = Vec::new();
    for word in text.split(' ').filter(|word| !word.is_empty()) {
        match parts.last_mut() {
            Some(last) if !last.trim_end_matches('"').ends_with(marks) => {
                last.push(' ');
                last.push_str(word);
            }
            _ => parts.push(word.to_string()),
        }
    }
    parts
}

/// `text` with a capital first and a stop last, which the model expects.
fn sentence(text: &str) -> String {
    let mut characters = text.chars();
    let capital: String = characters
        .next()
        .into_iter()
        .flat_map(char::to_uppercase)
        .chain(characters)
        .collect();
    if capital.ends_with(char::is_alphanumeric) {
        format!("{capital}.")
    } else {
        capital
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A token a word.
    fn words(text: &str) -> usize {
        text.split(' ').count()
    }

    fn many(word: &str, count: usize) -> String {
        vec![word; count].join(" ")
    }

    #[test]
    fn short_sentences_are_said_together() {
        assert_eq!(breaths("done. I told Dana", words), ["Done. I told Dana."]);
        assert_eq!(breaths(" \n", words), Vec::<String>::new());
        assert_eq!(breaths("—", words), Vec::<String>::new());
    }

    #[test]
    fn what_is_past_the_limit_splits_between_sentences() {
        let long = many("la", 30);
        assert_eq!(
            breaths(&format!("{long}. {long}! Yes"), words),
            [
                format!("La {}.", many("la", 29)),
                format!("La {}! Yes.", many("la", 29))
            ]
        );
    }

    #[test]
    fn a_long_sentence_splits_at_a_comma_or_else_between_words() {
        let long = many("la", 30);
        assert_eq!(
            breaths(&format!("{long}, {long}"), words),
            [
                format!("La {},", many("la", 29)),
                format!("La {}.", many("la", 29))
            ]
        );
        let counted: Vec<usize> = breaths(&many("la", 120), words)
            .iter()
            .map(|breath| words(breath))
            .collect();
        assert_eq!(counted, [50, 50, 20]);
    }

    #[test]
    fn it_is_written_in_characters_the_model_knows() {
        assert_eq!(
            breaths("It’s “really” done — **now** (or soon)…", words),
            ["It's \"really\" done, now, or soon."]
        );
        assert_eq!(breaths("Files:\n- one\n- a_b", words), ["Files: one. a b."]);
    }
}
