//! An option's descriptor and value, between SANE's memory and [`wire`].
//!
//! [`wire`]: crate::wire

use std::mem::size_of;

use super::{abi, decoded_text, text, until_null};
use crate::wire::{Kind, Limits, ScannerOption, Unit, Value};

/// What one descriptor is.
pub enum Entry {
    /// The title of the options after it.
    Group(String),
    /// All but its number, group and value.
    Option(ScannerOption),
}

/// Reads a descriptor. One of a kind SANE does not define reads as a button
/// that cannot be pressed.
pub fn described(option: &abi::OptionDescriptor) -> Entry {
    // SAFETY: a descriptor's strings are null or C strings that last as long
    // as it does.
    let (name, title, description) = unsafe {
        (
            text(option.name),
            text(option.title),
            text(option.description),
        )
    };
    let has = |capability| option.capabilities & capability != 0;
    let kind = match option.kind {
        abi::TYPE_BOOL => Some(Kind::Switch),
        abi::TYPE_INT => Some(Kind::Whole),
        abi::TYPE_FIXED => Some(Kind::Decimal),
        abi::TYPE_STRING => Some(Kind::Text),
        abi::TYPE_BUTTON => Some(Kind::Button),
        _ => None,
    };
    if option.kind == abi::TYPE_GROUP {
        Entry::Group(title)
    } else {
        Entry::Option(ScannerOption {
            option: 0,
            name,
            title,
            description,
            group: None,
            kind: kind.unwrap_or(Kind::Button),
            unit: unit(option.unit),
            length: match option.kind {
                abi::TYPE_INT | abi::TYPE_FIXED => {
                    u32::try_from(words_in(option)).expect("a C int's worth")
                }
                _ => 1,
            },
            limits: limits(option),
            value: None,
            active: !has(abi::CAP_INACTIVE),
            settable: has(abi::CAP_SOFT_SELECT) && kind.is_some(),
            automatic: has(abi::CAP_AUTOMATIC),
            advanced: has(abi::CAP_ADVANCED),
        })
    }
}

/// Zeroed memory for the option's value, or `None` for one without a value.
pub fn room(option: &abi::OptionDescriptor) -> Option<Vec<abi::Word>> {
    match option.kind {
        abi::TYPE_BOOL | abi::TYPE_INT | abi::TYPE_FIXED | abi::TYPE_STRING if option.size > 0 => {
            Some(vec![0; bytes_in(option).div_ceil(size_of::<abi::Word>())])
        }
        _ => None,
    }
}

/// The value SANE wrote into [`room`].
pub fn decoded(option: &abi::OptionDescriptor, words: &[abi::Word]) -> Option<Value> {
    match option.kind {
        abi::TYPE_BOOL => Some(Value::Switch {
            on: words.first().is_some_and(|word| *word != 0),
        }),
        abi::TYPE_INT | abi::TYPE_FIXED => Some(Value::Numbers {
            values: words
                .iter()
                .map(|word| number(option.kind, *word))
                .collect(),
        }),
        abi::TYPE_STRING => {
            let bytes: Vec<u8> = words
                .iter()
                .flat_map(|word| word.to_ne_bytes())
                .take_while(|byte| *byte != 0)
                .collect();
            Some(Value::Text {
                text: decoded_text(&bytes),
            })
        }
        _ => None,
    }
}

/// `value` as SANE reads it from [`room`], or `None` if it is not of the
/// option's kind and size.
pub fn encoded(option: &abi::OptionDescriptor, value: &Value) -> Option<Vec<abi::Word>> {
    let room = room(option)?;
    match (option.kind, value) {
        (abi::TYPE_BOOL, Value::Switch { on }) => Some(vec![abi::Word::from(*on)]),
        (abi::TYPE_INT | abi::TYPE_FIXED, Value::Numbers { values })
            if values.len() == room.len() =>
        {
            values
                .iter()
                .map(|value| word(option.kind, *value))
                .collect()
        }
        // A string ends with a null byte, which must fit too.
        (abi::TYPE_STRING, Value::Text { text })
            if text.len() < bytes_in(option) && !text.contains('\0') =>
        {
            let mut bytes = text.clone().into_bytes();
            bytes.resize(room.len() * size_of::<abi::Word>(), 0);
            Some(
                bytes
                    .as_chunks()
                    .0
                    .iter()
                    .map(|word| abi::Word::from_ne_bytes(*word))
                    .collect(),
            )
        }
        _ => None,
    }
}

fn limits(option: &abi::OptionDescriptor) -> Limits {
    let number = |word| number(option.kind, word);
    // SAFETY: `constraint_kind` says which member of the union is set, and
    // what it points to lasts as long as the descriptor.
    unsafe {
        match option.constraint_kind {
            abi::CONSTRAINT_RANGE => {
                option
                    .constraint
                    .range
                    .as_ref()
                    .map_or(Limits::Any, |range| Limits::Range {
                        min: number(range.min),
                        max: number(range.max),
                        step: number(range.quant),
                    })
            }
            abi::CONSTRAINT_WORD_LIST => {
                let list = option.constraint.word_list;
                // The first word is how many follow.
                list.as_ref().map_or(Limits::Any, |length| Limits::Numbers {
                    values: (1..=usize::try_from(*length).unwrap_or(0))
                        .map(|index| number(*list.add(index)))
                        .collect(),
                })
            }
            abi::CONSTRAINT_STRING_LIST => Limits::Texts {
                values: until_null(option.constraint.string_list)
                    .map(|string| text(string))
                    .collect(),
            },
            _ => Limits::Any,
        }
    }
}

fn unit(unit: u32) -> Unit {
    match unit {
        1 => Unit::Pixels,
        2 => Unit::Bits,
        3 => Unit::Millimeters,
        4 => Unit::Dpi,
        5 => Unit::Percent,
        6 => Unit::Microseconds,
        _ => Unit::None,
    }
}

/// A decimal is held in 65536ths.
const DECIMAL_ONE: f64 = 65536.0;

fn number(kind: u32, word: abi::Word) -> f64 {
    if kind == abi::TYPE_FIXED {
        f64::from(word) / DECIMAL_ONE
    } else {
        f64::from(word)
    }
}

/// `value` as a word, or `None` if one cannot hold it.
fn word(kind: u32, value: f64) -> Option<abi::Word> {
    let scaled = if kind == abi::TYPE_FIXED {
        value * DECIMAL_ONE
    } else {
        value
    }
    .round();
    if scaled >= f64::from(abi::Word::MIN) && scaled <= f64::from(abi::Word::MAX) {
        Some(scaled as abi::Word)
    } else {
        None
    }
}

fn bytes_in(option: &abi::OptionDescriptor) -> usize {
    usize::try_from(option.size).unwrap_or(0)
}

fn words_in(option: &abi::OptionDescriptor) -> usize {
    bytes_in(option) / size_of::<abi::Word>()
}
