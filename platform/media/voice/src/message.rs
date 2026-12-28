//! What `domicile-voice` and whoever started it say to each other, one line
//! each.

use serde::Serialize;

/// A line of the program's stdout, as JSON.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Message {
    /// The model is not on this computer, and is this big. Nothing is said,
    /// and this is the only line.
    NotDownloaded { bytes: u64 },
    /// It has started to talk.
    Speaking,
}

/// A line of the program's stdin. A closed stdin stops it at once.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Command {
    /// Say this, after what it was told before.
    Say(String),
    /// Nothing more is coming: finish, and exit.
    End,
}

/// A line that names no [`Command`].
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error("{0:?} is not a command: say <text> or end")]
pub struct Unknown(pub String);

impl std::str::FromStr for Command {
    type Err = Unknown;

    fn from_str(line: &str) -> Result<Self, Self::Err> {
        let line = line.trim_end();
        match line.split_once(' ') {
            Some(("say", text)) => Ok(Self::Say(text.to_string())),
            None if line == "end" => Ok(Self::End),
            _ => Err(Unknown(line.to_string())),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // `tests/voice.rs` reads the other message.
    #[test]
    fn speaking_is_a_json_object_named_by_its_kind() {
        let line = serde_json::to_string(&Message::Speaking);
        assert_eq!(line.expect("it is JSON"), r#"{"kind":"speaking"}"#);
    }

    #[test]
    fn a_command_says_the_rest_of_its_line_or_ends() {
        assert_eq!(
            "say End it all, say.\n".parse(),
            Ok(Command::Say("End it all, say.".into()))
        );
        assert_eq!("end\n".parse(), Ok(Command::End));
        assert_eq!("stop".parse::<Command>(), Err(Unknown("stop".into())));
        assert_eq!("end now".parse::<Command>(), Err(Unknown("end now".into())));
    }
}
