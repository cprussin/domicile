use std::collections::BTreeSet;

use crate::Random;

/// The short string literals in Rust `source`: the names a reader looks for,
/// so noise can say them.
pub fn words_in(source: &str) -> BTreeSet<String> {
    source
        .lines()
        .filter(|line| !line.trim_start().starts_with("//"))
        .flat_map(|line| line.split('"').skip(1).step_by(2))
        .filter(|word| (1..60).contains(&word.len()) && !word.contains(['{', '\\', '\n']))
        .map(str::to_string)
        .collect()
}

/// Text: one of `words`, or something a reader may not expect.
pub fn text(random: &mut Random, words: &[String]) -> String {
    match random.below(12) {
        0..6 if !words.is_empty() => words[random.below(words.len())].clone(),
        6 => String::new(),
        7 => random
            .of(&[
                "/",
                "//",
                "/proc/self/environ",
                "/dev/zero",
                "/dev/null",
                "..",
                "../../etc",
                "file:///",
                "file:///%",
                "file:///%ff%00.png",
                "data:image/png;base64,",
                "data:,",
                "http://[::1",
                "https://example.com/%E2%28%A1",
                "~",
                "-",
                "--",
                ":",
                "0",
                "-1",
                "NaN",
                "null",
                "%s%n%s",
                "<b>",
                "<img src=x>&amp;&#0;&#xffffffff;",
                "</b></b></b>",
                "\n",
                "\t",
                "\r\n",
                " ",
                "\u{0}",
                "a\u{0}b",
                "\u{feff}",
                "\u{202e}gnp.exe",
                "\u{1f468}\u{200d}\u{1f469}\u{200d}\u{1f467}",
                "e\u{301}\u{301}\u{301}",
                "\u{10ffff}",
                "ﬁ",
                "İ",
                "ß",
            ])
            .to_string(),
        8 => random
            .of(&["a", "<b>", "&", "/", "é", "\u{1f600}", "\n"])
            .repeat(random.of(&[2usize, 100, 255, 256, 5000])),
        9 if !words.is_empty() => {
            // Cut anywhere a character starts.
            let word = &words[random.below(words.len())];
            word.chars().take(random.below(word.len() + 1)).collect()
        }
        10 if !words.is_empty() => format!(
            "{}{}",
            words[random.below(words.len())],
            words[random.below(words.len())]
        ),
        _ => (0..random.below(12))
            .filter_map(|_| char::from_u32(random.below(0x3000) as u32))
            .collect(),
    }
}
