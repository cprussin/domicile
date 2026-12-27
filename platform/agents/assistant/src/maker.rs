//! The tools that make a desktop, beside the desk's own.

use std::collections::BTreeMap;
use std::sync::Arc;

use base64::prelude::{Engine, BASE64_STANDARD};
use domicile_host::screenshot;
use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::desk::{Kind, Outcome, Step, Works};
use crate::desktops::{Desktops, Mistake, PERMISSIONS};
use crate::guide;
use crate::showing::Showing;
use crate::tryout::Tries;
use crate::Failure;

/// The size of the pictures Settings shows, for a dense screen.
const LONGEST_SIDE: u32 = 480;

/// The most pixels a hidden desk's picture has, with room to spare.
const MOST_PIXELS: u64 = 4_000_000;

/// What the model works on.
pub enum Job<W> {
    /// What the user asked, with the desk's tools too.
    Any(W),
    /// A change to the desktop with this name, and nothing else. The user is on
    /// that desktop, which can't ask them about a step on the desk.
    Change(String),
}

/// The desk's tools, and those that make a desktop.
pub struct Maker<W, T> {
    job: Job<W>,
    tries: T,
    desktops: Desktops,
    showing: Arc<Showing>,
    guide: String,
    /// The desktops that ran as they are now, and their pictures. Only those
    /// are shown.
    ran: BTreeMap<String, Vec<u8>>,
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
    pub fn new(job: Job<W>, tries: T, desktops: Desktops, showing: Arc<Showing>) -> Maker<W, T> {
        let guide = match &job {
            Job::Any(works) => format!("{}\n\n{}", works.guide(), guide::guide()),
            Job::Change(_) => guide::guide(),
        };
        Maker {
            job,
            tries,
            desktops,
            showing,
            guide,
            ran: BTreeMap::new(),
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
            "write_desktop" => taken(arguments).and_then(|asked| self.write(asked, allows)),
            "change_desktop" => taken(arguments).and_then(|asked| self.change(&asked, allows)),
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

    /// Refuses another desktop than the one the user is changing.
    fn may_touch(&self, desktop: &str) -> Result<(), String> {
        match &self.job {
            Job::Change(name) if name != desktop => {
                Err(format!("The user is changing {name}. Work on that one."))
            }
            Job::Any(_) | Job::Change(_) => Ok(()),
        }
    }

    /// Asks before `desktop` changes, once the user was shown it or ran it: it
    /// may be the one they use, which runs its new files at the next start and asks
    /// nothing. `permissions` are what it may do from then on, if that changes.
    fn may_change(
        &self,
        desktop: &str,
        permissions: Option<&[String]>,
        allows: &mut dyn FnMut(&Step) -> bool,
    ) -> Result<(), String> {
        self.may_touch(desktop)?;
        let had = match &self.job {
            // They asked for the change.
            Job::Change(_) => None,
            Job::Any(_) => self.desktops.was_shown(desktop).map_err(told)?,
        };
        let Some(had) = had else {
            return Ok(());
        };
        let name = desktop.replace('-', " ");
        let more: Vec<&str> = permissions
            .unwrap_or_default()
            .iter()
            .filter(|permission| !had.contains(permission))
            .map(String::as_str)
            .collect();
        let step = match more.is_empty() {
            true => Step {
                what: format!("Change your desktop, “{name}”"),
                kind: Kind::Unread,
                again: Some(format!("changes to “{name}”")),
            },
            false => Step {
                what: format!(
                    "Change your desktop, “{name}”, and let it use: {}",
                    more.join(", ")
                ),
                kind: Kind::Known,
                again: None,
            },
        };
        match allows(&step) {
            true => Ok(()),
            false => Err("The user said no.".to_string()),
        }
    }

    fn write(
        &mut self,
        asked: Write,
        allows: &mut dyn FnMut(&Step) -> bool,
    ) -> Result<Vec<Value>, String> {
        self.may_change(&asked.desktop, asked.permissions.as_deref(), allows)?;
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

    fn change(
        &mut self,
        asked: &Change,
        allows: &mut dyn FnMut(&Step) -> bool,
    ) -> Result<Vec<Value>, String> {
        self.may_change(&asked.desktop, None, allows)?;
        self.desktops
            .change(&asked.desktop, &asked.path, &asked.find, &asked.replace)
            .map_err(told)?;
        self.ran.remove(&asked.desktop);
        Ok(text("Changed. Try it next.".to_string()))
    }

    fn try_out(&mut self, desktop: &str) -> Result<Vec<Value>, String> {
        let project = self.desktops.project(desktop).map_err(told)?;
        let tried = self.tries.try_out(&project)?;
        self.ran.insert(desktop.to_string(), tried.picture.clone());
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
        self.may_touch(desktop)?;
        let project = self.desktops.project(desktop).map_err(told)?;
        let Some(picture) = self.ran.get(desktop) else {
            return Err("Try it first, as it is now.".to_string());
        };
        let name = desktop.replace('-', " ");
        // It takes over the screen and hears the keyboard, so it is only for a
        // user who asked for one. The first time, Domicile asks them too.
        let step = Step {
            what: format!("Switch to your new desktop, “{name}”"),
            kind: Kind::Unread,
            again: Some(format!("showing changes to “{name}”")),
        };
        let agreed = match &self.job {
            Job::Any(_) => allows(&step),
            // They are on it, and asked for the change.
            Job::Change(_) => true,
        };
        if !agreed {
            return Err("The user said no.".to_string());
        }
        self.tries.show(&project)?;
        self.desktops
            .pictured(desktop, &small(picture)?)
            .map_err(told)?;
        self.showing.shown(desktop)?;
        Ok(text(
            "The user sees it now, with a card to keep it, go back or ask for a change."
                .to_string(),
        ))
    }
}

impl<W: Works, T: Tries> Works for Maker<W, T> {
    fn guide(&self) -> &str {
        &self.guide
    }

    fn tools(&mut self) -> Result<Vec<Value>, Failure> {
        let mut tools = match &mut self.job {
            Job::Any(works) => works.tools()?,
            Job::Change(_) => Vec::new(),
        };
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
            None => match &mut self.job {
                Job::Any(works) => works.call(tool, arguments, allows),
                Job::Change(_) => Ok(Outcome::refused("There is no such tool now.")),
            },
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

/// `picture`, a PNG, as small as Settings shows it.
fn small(picture: &[u8]) -> Result<Vec<u8>, String> {
    let shot = screenshot::decode(picture, MOST_PIXELS)?;
    Ok(screenshot::encode(&screenshot::fit(&shot, LONGEST_SIDE)))
}

fn text(text: String) -> Vec<Value> {
    vec![json!({"type": "text", "text": text})]
}

fn told(mistake: Mistake) -> String {
    mistake.to_string()
}
