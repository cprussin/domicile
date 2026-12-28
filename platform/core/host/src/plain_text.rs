//! Text someone else chose, as a question to the user shows it.

/// `text` with each character that changes how the rest reads, or that can't
/// be seen, spelled out: a right-to-left override can make one address or
/// command read as another. Lines and tabs stay.
pub fn plainly(text: &str) -> String {
    text.chars()
        .map(|character| match misleads(character) {
            true => character.escape_unicode().to_string(),
            false => character.to_string(),
        })
        .collect()
}

/// Joiners are not among these: emoji and some languages need them. Nor are
/// variation selectors, which Japanese names need. Some are blank, though
/// Unicode calls them letters or symbols.
fn misleads(character: char) -> bool {
    match character {
        '\n' | '\t' => false,
        '\u{ad}'
        | '\u{61c}'
        | '\u{115f}'
        | '\u{1160}'
        | '\u{180e}'
        | '\u{200b}'
        | '\u{200e}'
        | '\u{200f}'
        | '\u{2028}'..='\u{202e}'
        | '\u{2060}'..='\u{2069}'
        | '\u{2800}'
        | '\u{3164}'
        | '\u{feff}'
        | '\u{ffa0}'
        | '\u{e0000}'..='\u{e007f}' => true,
        other => other.is_control(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_turns_text_around_or_hides_is_spelled_out() {
        assert_eq!(
            plainly("evil.example/\u{202e}elpmaxe.knab"),
            "evil.example/\\u{202e}elpmaxe.knab"
        );
        assert_eq!(plainly("a\u{200b}b\r"), "a\\u{200b}b\\u{d}");
        for blank in ['\u{115f}', '\u{2800}', '\u{3164}', '\u{ffa0}'] {
            assert_eq!(
                plainly(&blank.to_string()),
                blank.escape_unicode().to_string()
            );
        }
    }

    #[test]
    fn what_people_write_stays() {
        let written = "Grüße an Łukasz,\n\tשלום 👩\u{200d}🚀";
        assert_eq!(plainly(written), written);
    }
}
