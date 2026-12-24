//! Which way the letters of a word run across the page.

/// Letters of a word that run the same way.
#[derive(Clone, Debug, PartialEq)]
pub struct Run {
    pub text: String,
    pub leftward: bool,
}

/// `word` in reading order. In a word of a right-to-left script, numbers and
/// Latin letters still run rightward.
pub fn runs(word: &str) -> Vec<Run> {
    let letters: Vec<char> = word.chars().collect();
    let is_leftward = letters.iter().any(|letter| is_right_to_left(*letter));
    let mut runs: Vec<Run> = Vec::new();
    for (at, letter) in letters.iter().enumerate() {
        let before = runs.last().is_some_and(|run| !run.leftward);
        let after = letters.get(at + 1).is_some_and(|next| is_rightward(*next));
        // A point inside a number is part of it.
        let leftward = is_leftward
            && !is_rightward(*letter)
            && (is_right_to_left(*letter) || !(before && after));
        match runs.last_mut() {
            Some(run) if run.leftward == leftward => run.text.push(*letter),
            _ => runs.push(Run {
                text: letter.to_string(),
                leftward,
            }),
        }
    }
    runs
}

fn is_rightward(letter: char) -> bool {
    letter.is_alphanumeric() && !is_right_to_left(letter)
}

/// Whether `letter` is of Hebrew, Arabic or another script written right to
/// left. Their digits are not: numbers run rightward in all but a few.
fn is_right_to_left(letter: char) -> bool {
    letter.is_alphabetic()
        && matches!(
            letter,
            '\u{590}'..='\u{8ff}'
                | '\u{fb1d}'..='\u{fdff}'
                | '\u{fe70}'..='\u{fefe}'
                | '\u{10800}'..='\u{10fff}'
                | '\u{1e800}'..='\u{1efff}'
        )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn said(word: &str) -> Vec<(String, bool)> {
        runs(word)
            .into_iter()
            .map(|run| (run.text, run.leftward))
            .collect()
    }

    fn run(text: &str, leftward: bool) -> (String, bool) {
        (text.to_owned(), leftward)
    }

    #[test]
    fn a_word_of_one_script_is_one_run() {
        for (word, leftward) in [
            ("Gas,", false),
            ("12.50", false),
            ("٢٠٢٤", false),
            ("(שלום)", true),
            ("مرحبا،", true),
        ] {
            assert_eq!(said(word), [run(word, leftward)]);
        }
    }

    #[test]
    fn a_number_in_a_right_to_left_word_is_its_own() {
        assert_eq!(
            said("(ל-12.50)"),
            [run("(ל-", true), run("12.50", false), run(")", true)]
        );
    }
}
