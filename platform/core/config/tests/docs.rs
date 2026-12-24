//! The docs match the config: their examples parse, they name every key and
//! only keys there are, and the defaults they state are the defaults.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use domicile_config::Config;
use serde_json::Value;

/// The pages that show config files: the user guide and the reference.
fn pages() -> Vec<PathBuf> {
    let docs = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../docs");
    let mut pages: Vec<PathBuf> = fs::read_dir(docs.join("use"))
        .expect("the user guide is there")
        .map(|entry| entry.expect("a guide page").path())
        .filter(|path| path.extension().is_some_and(|ext| ext == "md"))
        .collect();
    pages.extend(
        [
            "SHELL-CONFIG.md",
            "RUNNING-A-DESKTOP.md",
            "DISPLAYS.md",
            "IDLE.md",
            "LOCK.md",
        ]
        .map(|page| docs.join(page)),
    );
    pages
}

/// Each ```json block of `text`.
fn json_blocks(text: &str) -> Vec<&str> {
    text.split("```json\n")
        .skip(1)
        .map(|rest| rest.split("```").next().expect("a block ends"))
        .collect()
}

#[test]
fn every_config_example_in_the_docs_parses() {
    let mut failures = Vec::new();
    for page in pages() {
        let text = fs::read_to_string(&page).expect("the page reads");
        for block in json_blocks(&text) {
            if let Err(error) = Config::parse(block) {
                failures.push(format!("{}:\n{block}\n{error}", page.display()));
            }
        }
    }
    assert!(failures.is_empty(), "{}", failures.join("\n\n"));
}

/// Every config key's path, such as `input.keyboard.repeat`, with its default
/// where it has one. A list's or a map's entries are under its own path.
fn keys() -> BTreeMap<String, Option<Value>> {
    let schema = serde_json::to_value(schemars::schema_for!(Config)).expect("a schema is JSON");
    let mut keys = BTreeMap::new();
    add_keys(&schema, &schema, "", &mut keys);
    keys.remove("$schema");
    keys
}

fn add_keys(root: &Value, node: &Value, path: &str, keys: &mut BTreeMap<String, Option<Value>>) {
    if let Some(reference) = node["$ref"].as_str() {
        let name = reference.trim_start_matches("#/$defs/");
        add_keys(root, &root["$defs"][name], path, keys);
    }
    for (key, property) in node["properties"].as_object().into_iter().flatten() {
        let path = if path.is_empty() {
            key.clone()
        } else {
            format!("{path}.{key}")
        };
        keys.insert(path.clone(), property.get("default").cloned());
        add_keys(root, property, &path, keys);
    }
    for choices in ["anyOf", "oneOf", "allOf"] {
        for choice in node[choices].as_array().into_iter().flatten() {
            add_keys(root, choice, path, keys);
        }
    }
    for entries in ["items", "additionalProperties"] {
        if node[entries].is_object() {
            add_keys(root, &node[entries], path, keys);
        }
    }
}

/// What `text` has between backticks, line by line.
fn code_spans(text: &str) -> impl Iterator<Item = &str> {
    text.lines()
        .filter(|line| !line.starts_with("```"))
        .flat_map(|line| line.split('`').skip(1).step_by(2))
}

#[test]
fn the_docs_name_every_config_key() {
    let docs: String = pages()
        .iter()
        .map(|page| fs::read_to_string(page).expect("the page reads"))
        .collect();
    let missing: Vec<String> = keys()
        .into_keys()
        .filter(|path| {
            let key = path.rsplit('.').next().expect("a path has a key");
            !docs.contains(&format!("\"{key}\":"))
                && !code_spans(&docs)
                    .any(|span| span == key || span.ends_with(&format!(".{key}")) || path == span)
        })
        .collect();
    assert!(missing.is_empty(), "no page names {}", missing.join(", "));
}

#[test]
fn every_config_key_the_docs_name_exists() {
    let keys = keys();
    let mut unknown = Vec::new();
    for page in pages() {
        let text = fs::read_to_string(&page).expect("the page reads");
        for span in code_spans(&text) {
            let is_path = span.contains('.')
                && span.split('.').all(|key| {
                    !key.is_empty() && key.chars().all(|c| c.is_ascii_lowercase() || c == '_')
                });
            let section = span.split('.').next().expect("a first key");
            // The shell declares what its options are, and `shell.js` is a file.
            let is_ours =
                keys.contains_key(section) && section != "shell_options" && !span.ends_with(".js");
            if is_path && is_ours && !keys.contains_key(span) {
                unknown.push(format!("{}: {span}", page.display()));
            }
        }
    }
    assert!(unknown.is_empty(), "{}", unknown.join("\n"));
}

/// The rows of each table with a "Default" column: its keys, and the default
/// it states.
fn stated_defaults(text: &str) -> Vec<(Vec<&str>, &str)> {
    text.split("| Key | Values | Default |\n")
        .skip(1)
        .flat_map(|table| {
            table
                .lines()
                .skip(1)
                .take_while(|line| line.starts_with('|'))
        })
        .map(|row| {
            let cells: Vec<&str> = row.trim_matches('|').split(" | ").collect();
            let default = cells.last().expect("a default").trim();
            (code_spans(cells[0]).collect(), default)
        })
        .collect()
}

#[test]
fn the_defaults_the_reference_states_are_the_defaults() {
    let keys = keys();
    let reference = pages()
        .into_iter()
        .find(|page| page.ends_with("SHELL-CONFIG.md"))
        .expect("the reference is a page");
    let text = fs::read_to_string(reference).expect("the page reads");
    let rows = stated_defaults(&text);
    assert!(!rows.is_empty(), "no table states defaults");
    let mut wrong = Vec::new();
    for (names, stated) in rows {
        for name in names {
            let default = keys
                .get(name)
                .or_else(|| keys.get(&format!("input.{name}")))
                .unwrap_or_else(|| panic!("{name} is a key"))
                .clone()
                .unwrap_or(Value::Null);
            let states = if stated.starts_with("unset") {
                Value::Null
            } else {
                serde_json::from_str(stated.trim_matches('`')).expect("a default is JSON")
            };
            let same = match (&states, &default) {
                (Value::Number(states), Value::Number(default)) => {
                    states.as_f64() == default.as_f64()
                }
                _ => states == default,
            };
            if !same {
                wrong.push(format!(
                    "{name}: the page says {stated}, and it is {default}"
                ));
            }
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}
