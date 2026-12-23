//! The tools that make a desktop, beside the desk's own.

use std::collections::BTreeSet;

use base64::prelude::{Engine, BASE64_STANDARD};
use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::desk::{Kind, Outcome, Step, Works};
use crate::desktops::{Desktops, Mistake, PERMISSIONS};
use crate::guide;
use crate::tryout::Tries;
use crate::Failure;

/// The desk's tools, and those that make a desktop.
pub struct Maker<W, T> {
    works: W,
    tries: T,
    desktops: Desktops,
    guide: String,
    /// The desktops that ran as they are now. Only those are shown.
    ran: BTreeSet<String>,
}

#[derive(Deserialize)]
struct Read {
    desktop: String,
}

#[derive(Deserialize)]
struct Guide {
    document: String,
    section: Option<String>,
}

#[derive(Deserialize)]
struct Write {
    desktop: String,
    files: Vec<File>,
    permissions: Option<Vec<String>>,
}

#[derive(Deserialize)]
struct File {
    path: String,
    text: String,
}

#[derive(Deserialize)]
struct Change {
    desktop: String,
    path: String,
    find: String,
    replace: String,
}

impl<W: Works, T: Tries> Maker<W, T> {
    pub fn new(works: W, tries: T, desktops: Desktops) -> Maker<W, T> {
        let guide = format!("{}\n\n{}", works.guide(), guide::guide());
        Maker {
            works,
            tries,
            desktops,
            guide,
            ran: BTreeSet::new(),
        }
    }

    /// Runs `tool`, if it makes desktops.
    fn makes(
        &mut self,
        tool: &str,
        arguments: &Value,
        allows: &mut dyn FnMut(&Step) -> bool,
    ) -> Option<Result<Vec<Value>, String>> {
        Some(match tool {
            "desktop_guide" => taken(arguments).and_then(|Guide { document, section }| {
                guide::document(&document, section.as_deref()).map(text)
            }),
            "list_desktops" => self.desktops.list().map_err(told).map(|names| {
                text(match names.is_empty() {
                    true => "There are none yet.".to_string(),
                    false => names.join("\n"),
                })
            }),
            "read_desktop" => taken(arguments).and_then(|Read { desktop }| self.read(&desktop)),
            "write_desktop" => taken(arguments).and_then(|asked| self.write(asked)),
            "change_desktop" => taken(arguments).and_then(|asked| self.change(&asked)),
            "try_desktop" => taken(arguments).and_then(|Read { desktop }| self.try_out(&desktop)),
            "show_desktop" => {
                taken(arguments).and_then(|Read { desktop }| self.show(&desktop, allows))
            }
            _ => return None,
        })
    }

    fn read(&self, desktop: &str) -> Result<Vec<Value>, String> {
        let files = self.desktops.read(desktop).map_err(told)?;
        Ok(files
            .iter()
            .flat_map(|(path, source)| text(format!("{path}:\n{source}")))
            .collect())
    }

    fn write(&mut self, asked: Write) -> Result<Vec<Value>, String> {
        let files: Vec<(String, String)> = asked
            .files
            .into_iter()
            .map(|File { path, text }| (path, text))
            .collect();
        self.desktops
            .write(&asked.desktop, asked.permissions.as_deref(), &files)
            .map_err(told)?;
        self.ran.remove(&asked.desktop);
        Ok(text("Written. Try it next.".to_string()))
    }

    fn change(&mut self, asked: &Change) -> Result<Vec<Value>, String> {
        self.desktops
            .change(&asked.desktop, &asked.path, &asked.find, &asked.replace)
            .map_err(told)?;
        self.ran.remove(&asked.desktop);
        Ok(text("Changed. Try it next.".to_string()))
    }

    fn try_out(&mut self, desktop: &str) -> Result<Vec<Value>, String> {
        let project = self.desktops.project(desktop).map_err(told)?;
        let tried = self.tries.try_out(&project)?;
        self.ran.insert(desktop.to_string());
        let said = match tried.errors.as_slice() {
            [] => "It runs, with no errors. This is it with three websites open:".to_string(),
            errors => format!(
                "It runs, with errors:\n{}\nThis is it with three websites open:",
                errors.join("\n")
            ),
        };
        Ok([
            text(said),
            vec![json!({
                "type": "image",
                "mimeType": "image/png",
                "data": BASE64_STANDARD.encode(tried.picture),
            })],
        ]
        .concat())
    }

    fn show(
        &self,
        desktop: &str,
        allows: &mut dyn FnMut(&Step) -> bool,
    ) -> Result<Vec<Value>, String> {
        let project = self.desktops.project(desktop).map_err(told)?;
        if !self.ran.contains(desktop) {
            return Err("Try it first, as it is now.".to_string());
        }
        let name = desktop.replace('-', " ");
        // It takes over the screen and hears the keyboard, so it is only for a
        // user who asked for one. The first time, Domicile asks them too.
        let step = Step {
            what: format!("Switch to your new desktop, “{name}”"),
            kind: Kind::Unread,
            again: Some(format!("Show changes to “{name}”")),
        };
        if !allows(&step) {
            return Err("The user said no.".to_string());
        }
        self.tries.show(&project)?;
        Ok(text(
            "The user sees it now, with a card to keep it or go back.".to_string(),
        ))
    }
}

impl<W: Works, T: Tries> Works for Maker<W, T> {
    fn guide(&self) -> &str {
        &self.guide
    }

    fn tools(&mut self) -> Result<Vec<Value>, Failure> {
        let mut tools = self.works.tools()?;
        tools.extend(own_tools());
        Ok(tools)
    }

    fn call(
        &mut self,
        tool: &str,
        arguments: &Value,
        allows: &mut dyn FnMut(&Step) -> bool,
    ) -> Result<Outcome, Failure> {
        match self.makes(tool, arguments, allows) {
            Some(Ok(content)) => Ok(Outcome {
                content,
                failed: false,
            }),
            Some(Err(why)) => Ok(Outcome::refused(&why)),
            None => self.works.call(tool, arguments, allows),
        }
    }
}

fn own_tools() -> Vec<Value> {
    let desktop = json!({
        "type": "string",
        "description": "Its name: lowercase letters, digits and dashes, such as rainy-library.",
    });
    let path = json!({"type": "string", "description": "Such as src/index.tsx."});
    let one = |name: &str, does: &str| tool(name, does, json!({"desktop": desktop}), &["desktop"]);
    vec![
        tool(
            "desktop_guide",
            &format!(
                "Reads how a desktop does something. Without `section`, lists the document's \
                 sections. The documents: {}.",
                guide::documents()
            ),
            json!({"document": {"type": "string"}, "section": {"type": "string"}}),
            &["document"],
        ),
        tool(
            "list_desktops",
            "Lists the desktops you made for the user.",
            json!({}),
            &[],
        ),
        one("read_desktop", "Reads a desktop's files."),
        tool(
            "write_desktop",
            "Writes files of a desktop, making it if there is none. Files you leave out stay.",
            json!({
                "desktop": desktop,
                "files": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {"path": path, "text": {"type": "string"}},
                        "required": ["path", "text"],
                    },
                },
                "permissions": {
                    "type": "array",
                    "items": {"type": "string", "enum": PERMISSIONS},
                    "description": "Every permission it uses. Leave it out to keep those it has.",
                },
            }),
            &["desktop", "files"],
        ),
        tool(
            "change_desktop",
            "Replaces one piece of text in a desktop's file.",
            json!({
                "desktop": desktop,
                "path": path,
                "find": {"type": "string", "description": "The text there now, exactly. It must be in the file once."},
                "replace": {"type": "string"},
            }),
            &["desktop", "path", "find", "replace"],
        ),
        one(
            "try_desktop",
            "Builds and runs a desktop where the user can't see it. Answers its errors and a \
             picture of it.",
        ),
        one(
            "show_desktop",
            "Switches the user's screen to a desktop you tried, with their windows still open.",
        ),
    ]
}

fn tool(name: &str, does: &str, properties: Value, required: &[&str]) -> Value {
    json!({
        "name": name,
        "description": does,
        "inputSchema": {"type": "object", "properties": properties, "required": required},
    })
}

/// `arguments` as the tool takes them.
fn taken<A: DeserializeOwned>(arguments: &Value) -> Result<A, String> {
    A::deserialize(arguments).map_err(|why| format!("Its arguments are wrong: {why}."))
}

fn text(text: String) -> Vec<Value> {
    vec![json!({"type": "text", "text": text})]
}

fn told(mistake: Mistake) -> String {
    mistake.to_string()
}
