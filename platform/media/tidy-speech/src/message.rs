//! What `domicile-tidy-speech` and whoever started it say to each other, one
//! JSON object a line.

use serde::{Deserialize, Serialize};

/// A line of the program's stdin: text to tidy.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Said {
    pub text: String,
}

/// A line of the program's stdout.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Message {
    /// The model is not on this computer, and is this big. The only line.
    NotDownloaded { bytes: u64 },
    /// The model is on this computer. The first line.
    Loading,
    /// The text of the first line not yet answered, tidied.
    Tidied { text: String },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_message_is_an_object_that_names_its_kind() {
        let line = |message| serde_json::to_string(&message).expect("a message is JSON");
        assert_eq!(
            line(Message::NotDownloaded { bytes: 7 }),
            r#"{"kind":"not_downloaded","bytes":7}"#
        );
        assert_eq!(line(Message::Loading), r#"{"kind":"loading"}"#);
        assert_eq!(
            line(Message::Tidied { text: "Hi.".into() }),
            r#"{"kind":"tidied","text":"Hi."}"#
        );
    }

    #[test]
    fn text_to_tidy_is_an_object_too() {
        let said: Said = serde_json::from_str(r#"{"text":"Um, hi."}"#).expect("a text");
        assert_eq!(said.text, "Um, hi.");
    }
}
