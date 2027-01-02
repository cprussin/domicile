//! A JSON object edited one key at a time, every other value left as the user
//! wrote it. `serde_json`'s own map would sort the keys.

use std::fmt;

use serde::de::{Deserializer, MapAccess, Visitor};
use serde::Deserialize;
use serde_json::value::RawValue;

/// An object's keys, in order, each with its value's text.
#[derive(Debug, Default)]
pub struct WrittenJson(Vec<(String, String)>);

impl WrittenJson {
    pub fn parse(text: &str) -> Result<WrittenJson, String> {
        serde_json::from_str(text).map_err(|why| why.to_string())
    }

    /// The text of the value at `key`.
    pub fn get(&self, key: &str) -> Option<&str> {
        self.0
            .iter()
            .find(|(each, _)| each == key)
            .map(|(_, value)| value.as_str())
    }

    /// Puts `value`, JSON text that starts at no indent, at `key`: in the
    /// place of the one there, else last.
    pub fn set(&mut self, key: &str, value: String) {
        let value = value.replace('\n', "\n  ");
        match self.0.iter_mut().find(|(each, _)| each == key) {
            Some((_, old)) => *old = value,
            None => self.0.push((key.to_string(), value)),
        }
    }

    /// The object, a line for each key.
    pub fn text(&self) -> String {
        let lines: Vec<String> = self
            .0
            .iter()
            .map(|(key, value)| {
                let key = serde_json::to_string(key).expect("a string is JSON");
                format!("\n  {key}: {value}")
            })
            .collect();
        if lines.is_empty() {
            "{}".to_string()
        } else {
            format!("{{{}\n}}", lines.join(","))
        }
    }
}

impl<'de> Deserialize<'de> for WrittenJson {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct Keys;
        impl<'de> Visitor<'de> for Keys {
            type Value = WrittenJson;

            fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
                f.write_str("an object")
            }

            fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<WrittenJson, A::Error> {
                let mut keys = Vec::new();
                while let Some((key, value)) = map.next_entry::<String, Box<RawValue>>()? {
                    keys.push((key, value.get().to_string()));
                }
                Ok(WrittenJson(keys))
            }
        }
        deserializer.deserialize_map(Keys)
    }
}
