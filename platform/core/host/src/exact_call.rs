//! A system call written out field by field, and whether a request is it. See
//! `crate::system_parts`, which lists them.

use std::collections::BTreeMap;

use domicile_protocol::{Bus, SystemRequest};
use serde_json::{json, Value as Json};

/// One word of an argv, or one value of a D-Bus body.
#[derive(Clone, Copy)]
pub(crate) enum Word {
    Is(&'static str),
    OneOf(&'static [&'static str]),
    /// Any non-empty string.
    Name,
    /// A whole number: ASCII digits in an argv, an unsigned integer in a body.
    Whole,
    /// An `http` or `https` address.
    WebAddress,
    /// Text a program can't read as one of its options. Only in an argv.
    Said,
    /// A well-known bus name that starts with this prefix and has at least one
    /// more element. See [`is_name_elements`].
    Under(&'static str),
    /// An object path under this one, such as `/org/bluez/hci0` under
    /// `/org/bluez`.
    Within(&'static str),
    /// A D-Bus variant that holds a boolean: this one, or either. Only in a
    /// body.
    Switch(Option<bool>),
    /// This number. Only in a body.
    Number(i64),
    /// Any whole number, negative ones too. Only in a body.
    Integer,
    /// The variant that holds the integer 0. Only in a body.
    Zero,
    /// A list of exactly these strings. Only in a body.
    List(&'static [&'static str]),
    /// Any string, empty too. Only in a body.
    Text,
    /// A picture that names no file: an icon of the theme, or an image's
    /// `data:` URL. Only in a body.
    Icon,
    /// A notification's hints: its picture, as [`Word::Icon`], or none.
    /// Only in a body.
    Picture,
    /// A notification's actions: a press on it, or none. No buttons. Only in a
    /// body.
    Press,
    /// D-Bus options that only say why, in the user's words. Only in a body.
    Reason,
    /// A D-Bus dictionary with nothing in it. Only in a body.
    Nothing,
    /// The settings a new Wi-Fi profile starts from: nothing for an open
    /// network, or its password. Only in a body.
    WifiPassword,
}

/// A system call, field by field: every request that differs from it anywhere is
/// another call.
pub(crate) enum ExactCall {
    Call {
        bus: Bus,
        destination: Word,
        path: Word,
        interface: &'static str,
        member: &'static str,
        signature: &'static str,
        body: &'static [Word],
    },
    /// A match. Each field must fit the request's; `None` matches only a
    /// request that leaves the field out.
    Match {
        bus: Bus,
        sender: Option<Word>,
        path: Option<Word>,
        interface: Option<&'static str>,
        member: Option<&'static str>,
    },
    /// A process from `PATH` with no `cwd` or `stdin`, run with exactly `env`.
    Spawn {
        argv: &'static [Word],
        env: &'static [(&'static str, &'static str)],
    },
    /// A process from `PATH` with `stdin`, and no `cwd` or `env`.
    Piped { argv: &'static [Word] },
}

/// Whether `request` is `call`.
pub(crate) fn fits(call: &ExactCall, request: &SystemRequest) -> bool {
    match (call, request) {
        (
            ExactCall::Call {
                bus,
                destination,
                path,
                interface,
                member,
                signature,
                body,
            },
            SystemRequest::DbusCall {
                bus: on,
                destination: called,
                path: at,
                interface: through,
                member: calling,
                signature: typed,
                body: with,
            },
        ) => {
            on == bus
                && word_fits(*destination, called)
                && word_fits(*path, at)
                && through == interface
                && calling == member
                && typed == signature
                && body_fits(body, with)
        }
        (
            ExactCall::Match {
                bus,
                sender,
                path,
                interface,
                member,
            },
            SystemRequest::DbusMatch {
                bus: on,
                sender: from,
                path: at,
                interface: through,
                member: heard,
            },
        ) => {
            on == bus
                && part_fits(*sender, from.as_deref())
                && part_fits(*path, at.as_deref())
                && through.as_deref() == *interface
                && heard.as_deref() == *member
        }
        (
            ExactCall::Spawn { argv, env },
            SystemRequest::Spawn {
                argv: run,
                cwd: None,
                env: with,
                stdin: false,
            },
        ) => argv_fits(argv, run) && *with == environment(env),
        (
            ExactCall::Piped { argv },
            SystemRequest::Spawn {
                argv: run,
                cwd: None,
                env,
                stdin: true,
            },
        ) => argv_fits(argv, run) && env.is_empty(),
        _ => false,
    }
}

/// Whether `run` holds one argument per word that fits it.
fn argv_fits(words: &[Word], run: &[String]) -> bool {
    words.len() == run.len()
        && words
            .iter()
            .zip(run)
            .all(|(word, arg)| word_fits(*word, arg))
}

/// Whether a match's sender or path is `word`, both left out for `None`.
fn part_fits(word: Option<Word>, named: Option<&str>) -> bool {
    match (word, named) {
        (Some(word), Some(named)) => word_fits(word, named),
        (None, None) => true,
        _ => false,
    }
}

fn word_fits(word: Word, arg: &str) -> bool {
    match word {
        Word::Is(is) => arg == is,
        Word::OneOf(words) => words.contains(&arg),
        Word::Name => !arg.is_empty(),
        Word::Whole => !arg.is_empty() && arg.bytes().all(|byte| byte.is_ascii_digit()),
        Word::Under(prefix) => {
            arg.len() <= MAX_NAME && arg.strip_prefix(prefix).is_some_and(is_name_elements)
        }
        Word::Said => !arg.is_empty() && !arg.starts_with('-'),
        Word::WebAddress => arg.starts_with("http://") || arg.starts_with("https://"),
        Word::Within(parent) => is_path_within(parent, arg),
        Word::Switch(_)
        | Word::Number(_)
        | Word::Integer
        | Word::Zero
        | Word::List(_)
        | Word::Text
        | Word::Icon
        | Word::Picture
        | Word::Press
        | Word::Reason
        | Word::Nothing
        | Word::WifiPassword => false,
    }
}

/// The D-Bus specification's longest bus name.
const MAX_NAME: usize = 255;

/// Whether `rest` is the dot-separated elements of a well-known bus name: each
/// one non-empty, of `[A-Za-z0-9_-]`, and not starting with a digit.
fn is_name_elements(rest: &str) -> bool {
    rest.split('.').all(|element| {
        element
            .bytes()
            .next()
            .is_some_and(|first| !first.is_ascii_digit())
            && element
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
    })
}

/// Whether `path` is an object path under `parent`.
pub(crate) fn is_path_within(parent: &str, path: &str) -> bool {
    path.strip_prefix(parent)
        .and_then(|rest| rest.strip_prefix('/'))
        .is_some_and(|rest| rest.split('/').all(is_path_element))
}

/// Whether `element` is one of an object path's: non-empty, of `[A-Za-z0-9_]`.
fn is_path_element(element: &str) -> bool {
    !element.is_empty()
        && element
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
}

/// Whether `value` is a variant that holds `is`, or either boolean.
fn is_switch(value: &Json, is: Option<bool>) -> bool {
    [true, false]
        .iter()
        .filter(|held| is.is_none_or(|is| is == **held))
        .any(|held| *value == json!({ "signature": "b", "value": held }))
}

/// Whether `value` is a picture that names no file: the notification server
/// reads the file at a path, and shows it to the shell.
fn is_icon(value: &Json) -> bool {
    value
        .as_str()
        .is_some_and(|name| !name.contains('/') || name.starts_with("data:image/"))
}

fn is_picture(value: &Json) -> bool {
    let picture = &value["image-path"]["value"];
    *value == json!({})
        || is_icon(picture)
            && *value == json!({ "image-path": { "signature": "s", "value": picture } })
}

fn is_press(value: &Json) -> bool {
    *value == json!([]) || value[1].is_string() && *value == json!(["default", value[1]])
}

fn is_wifi_password(value: &Json) -> bool {
    let password = &value["802-11-wireless-security"]["psk"]["value"];
    *value == json!({})
        || password.is_string()
            && *value
                == json!({
                    "802-11-wireless-security": {
                        "psk": { "signature": "s", "value": password },
                    },
                })
}

/// Whether `body`, JSON text, holds one value per word that fits it.
fn body_fits(words: &[Word], body: &str) -> bool {
    match serde_json::from_str::<Json>(body) {
        Ok(Json::Array(values)) => {
            values.len() == words.len()
                && words.iter().zip(&values).all(|(word, value)| match word {
                    Word::Whole => value.is_u64(),
                    Word::Switch(is) => is_switch(value, *is),
                    Word::Number(is) => value.as_i64() == Some(*is),
                    Word::Integer => value.is_i64(),
                    Word::Zero => *value == json!({ "signature": "i", "value": 0 }),
                    Word::List(strings) => *value == json!(strings),
                    Word::Text => value.is_string(),
                    Word::Icon => is_icon(value),
                    Word::Picture => is_picture(value),
                    Word::Press => is_press(value),
                    Word::Reason => {
                        let reason = &value["reason"]["value"];
                        reason.is_string()
                            && *value == json!({ "reason": { "signature": "s", "value": reason } })
                    }
                    Word::Nothing => *value == json!({}),
                    Word::WifiPassword => is_wifi_password(value),
                    _ => value.as_str().is_some_and(|text| word_fits(*word, text)),
                })
        }
        _ => false,
    }
}

fn environment(env: &[(&str, &str)]) -> BTreeMap<String, String> {
    env.iter()
        .map(|(name, value)| (name.to_string(), value.to_string()))
        .collect()
}
