use serde_json::{json, Map, Number, Value};

use crate::words::text;
use crate::Random;

/// How deep a value nests before its lists are empty.
const DEEPEST: usize = 9;

/// Lines of JSON that follow a schema, or mostly.
pub struct Lines {
    schema: Value,
    words: Vec<String>,
    /// How many values in a thousand break the schema.
    odd: usize,
}

impl Lines {
    /// Lines of `schema`, breaking it in `odd` values of a thousand. Free text
    /// is often one of `words` or a name the schema says.
    pub fn of(schema: &str, words: impl IntoIterator<Item = String>, odd: usize) -> Lines {
        let schema: Value = serde_json::from_str(schema).expect("a schema is JSON");
        let mut names: Vec<String> = words.into_iter().collect();
        constants(&schema, &mut names);
        names.sort();
        names.dedup();
        Lines {
            schema,
            words: names,
            odd,
        }
    }

    pub fn words(&self) -> &[String] {
        &self.words
    }

    /// Say `word` too from now on, such as a name the other end gave.
    pub fn learn(&mut self, word: String) {
        self.words.push(word);
    }

    /// The choices of the definition `name`, which is one of several shapes.
    pub fn choices(&self, name: &str) -> &[Value] {
        self.definition(name)["oneOf"]
            .as_array()
            .unwrap_or_else(|| panic!("{name} is no choice of shapes"))
    }

    /// A value of the definition `name`.
    pub fn value(&self, random: &mut Random, name: &str) -> Value {
        self.make(random, self.definition(name), 0)
    }

    /// A value of `schema`, a part of this one.
    pub fn value_of(&self, random: &mut Random, schema: &Value) -> Value {
        self.make(random, schema, 0)
    }

    /// A value of the schema itself.
    pub fn root(&self, random: &mut Random) -> Value {
        self.make(random, &self.schema, 0)
    }

    /// `value` with some of what it holds, `odd` in a thousand, made something
    /// else, left out or said twice.
    pub fn upset(&self, random: &mut Random, value: &Value) -> Value {
        if random.below(1000) < self.odd {
            return self.anything(random, 0);
        }
        match value {
            Value::Object(fields) => fields
                .iter()
                .filter_map(|(name, field)| {
                    let kept = random.below(1000) >= self.odd;
                    kept.then(|| (name.clone(), self.upset(random, field)))
                })
                .collect::<Map<_, _>>()
                .into(),
            Value::Array(each) => each
                .iter()
                .flat_map(|each| {
                    let times = match random.below(1000) < self.odd {
                        true => random.of(&[0usize, 2]),
                        false => 1,
                    };
                    (0..times)
                        .map(|_| self.upset(random, each))
                        .collect::<Vec<_>>()
                })
                .collect(),
            same => same.clone(),
        }
    }

    fn definition(&self, name: &str) -> &Value {
        self.schema["$defs"]
            .get(name)
            .unwrap_or_else(|| panic!("the schema defines no {name}"))
    }

    fn make(&self, random: &mut Random, schema: &Value, depth: usize) -> Value {
        if random.below(1000) < self.odd {
            return self.anything(random, depth);
        }
        if let Some(name) = schema["$ref"].as_str() {
            let name = name.trim_start_matches("#/$defs/");
            return self.make(random, self.definition(name), depth + 1);
        }
        if let Some(constant) = schema.get("const") {
            return constant.clone();
        }
        if let Some(choices) = schema["enum"].as_array() {
            return choices[random.below(choices.len())].clone();
        }
        // A tagged shape can hold a choice of shapes beside its own fields.
        let chosen = ["oneOf", "anyOf"]
            .iter()
            .find_map(|choice| schema[*choice].as_array())
            .map(|choices| {
                let choice = random.below(choices.len());
                self.make(random, &choices[choice], depth + 1)
            });
        match (chosen, schema["properties"].is_object()) {
            (Some(Value::Object(mut chosen)), true) => {
                chosen.extend(self.object(random, schema, depth));
                Value::Object(chosen)
            }
            (Some(chosen), _) => chosen,
            (None, _) => self.typed(random, schema, depth),
        }
    }

    fn typed(&self, random: &mut Random, schema: &Value, depth: usize) -> Value {
        let named = match &schema["type"] {
            Value::Array(types) => types[random.below(types.len())].as_str(),
            named => named.as_str(),
        };
        match named {
            Some("null") => Value::Null,
            Some("boolean") => Value::Bool(random.chance(50)),
            Some("integer") => within(schema, random.whole() as f64)
                .map_or_else(|| json!(random.whole()), |bound| json!(bound as i64)),
            Some("number") => {
                let number = random.number();
                json!(within(schema, number).unwrap_or(number))
            }
            Some("string") => json!(text(random, &self.words)),
            Some("array") => self.list(random, schema, depth),
            Some("object") => Value::Object(self.object(random, schema, depth)),
            _ => self.anything(random, depth),
        }
    }

    fn list(&self, random: &mut Random, schema: &Value, depth: usize) -> Value {
        if let Some(each) = schema["prefixItems"].as_array() {
            return each
                .iter()
                .map(|each| self.make(random, each, depth + 1))
                .collect();
        }
        let least = schema["minItems"].as_u64().unwrap_or(0) as usize;
        let most = match depth {
            0..DEEPEST => random.of(&[0usize, 1, 1, 2, 3, 6]),
            _ => 0,
        };
        let most = schema["maxItems"]
            .as_u64()
            .map_or(most, |bound| most.min(bound as usize));
        (0..most.max(least))
            .map(|_| self.make(random, &schema["items"], depth + 1))
            .collect()
    }

    fn object(&self, random: &mut Random, schema: &Value, depth: usize) -> Map<String, Value> {
        let required: Vec<&str> = schema["required"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .collect();
        let mut made = Map::new();
        for (name, field) in schema["properties"].as_object().into_iter().flatten() {
            let kept = match required.contains(&name.as_str()) {
                true => random.below(1000) >= self.odd,
                false => depth < DEEPEST && random.chance(40),
            };
            if kept {
                made.insert(name.clone(), self.make(random, field, depth + 1));
            }
        }
        let more = &schema["additionalProperties"];
        if more.is_object() && depth < DEEPEST {
            for _ in 0..random.below(4) {
                let name = text(random, &self.words);
                made.insert(name, self.make(random, more, depth + 1));
            }
        }
        made
    }

    /// A value of no schema.
    fn anything(&self, random: &mut Random, depth: usize) -> Value {
        match random.below(if depth < DEEPEST { 9 } else { 6 }) {
            0 => Value::Null,
            1 => Value::Bool(random.chance(50)),
            2 => json!(random.whole()),
            3 => json!(random.bits()),
            4 => Number::from_f64(random.number()).map_or(Value::Null, Value::Number),
            5 => json!(text(random, &self.words)),
            6 => json!([]),
            7 => (0..random.below(4))
                .map(|_| self.anything(random, depth + 1))
                .collect(),
            _ => (0..random.below(4))
                .map(|_| {
                    let name = text(random, &self.words);
                    (name, self.anything(random, depth + 1))
                })
                .collect::<Map<_, _>>()
                .into(),
        }
    }
}

/// `number` brought within `schema`'s bounds, or nothing when it has none.
fn within(schema: &Value, number: f64) -> Option<f64> {
    let least = schema["minimum"]
        .as_f64()
        .or_else(|| schema["exclusiveMinimum"].as_f64());
    let most = schema["maximum"]
        .as_f64()
        .or_else(|| schema["exclusiveMaximum"].as_f64())
        .or_else(|| match schema["format"].as_str() {
            Some("uint8") => Some(f64::from(u8::MAX)),
            Some("uint16") => Some(f64::from(u16::MAX)),
            Some("uint32") => Some(f64::from(u32::MAX)),
            Some("int32") => Some(f64::from(i32::MAX)),
            _ => None,
        });
    match (least, most) {
        (None, None) => None,
        _ => Some(
            number
                .max(least.unwrap_or(f64::from(i32::MIN)))
                .min(most.unwrap_or(f64::MAX)),
        ),
    }
}

/// Every name `schema` has a constant or a field for.
fn constants(schema: &Value, names: &mut Vec<String>) {
    match schema {
        Value::Object(fields) => {
            for (name, field) in fields {
                match (name.as_str(), field) {
                    ("const", Value::String(constant)) => names.push(constant.clone()),
                    ("properties", Value::Object(properties)) => {
                        names.extend(properties.keys().cloned());
                    }
                    _ => {}
                }
                if name != "description" {
                    constants(field, names);
                }
            }
        }
        Value::Array(each) => each.iter().for_each(|each| constants(each, names)),
        _ => {}
    }
}
