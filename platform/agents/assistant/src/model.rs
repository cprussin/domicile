//! Thinking: the model behind the assistant, over OpenAI's Responses API with
//! the user's ChatGPT plan.

use std::io::BufRead;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

use crate::account::Accounts;
use crate::http::refusal;
use crate::keyring::Keyring;
use crate::Failure;

/// The model that works the desk when the user picked none.
pub const MODEL: &str = "gpt-6-sol";

/// How often a question looks for being stopped.
const LOOK_EVERY: Duration = Duration::from_millis(100);

/// What a model is asked.
pub struct Question<'a> {
    pub model: &'a str,
    /// The rules it works by.
    pub instructions: &'a str,
    /// The conversation, as Responses API items.
    pub items: &'a [Value],
    /// The functions it may call.
    pub tools: &'a [Value],
}

/// What a model answered.
#[derive(Debug, Default, PartialEq)]
pub struct Thought {
    /// Its items, handed back as they are with the next question.
    pub items: Vec<Value>,
    /// How many tokens the question took.
    pub asked: u64,
}

impl Thought {
    /// Its words, all together.
    pub fn text(&self) -> String {
        self.items
            .iter()
            .filter(|item| item["type"] == "message")
            .flat_map(|item| item["content"].as_array().into_iter().flatten())
            .filter_map(|part| part["text"].as_str())
            .collect()
    }
}

/// Something that thinks. `said` hears its words as they come, and answers
/// whether to go on.
pub trait Thinks {
    fn think(
        &self,
        question: &Question<'_>,
        said: &mut dyn FnMut(&str) -> bool,
    ) -> Result<Thought, Failure>;
}

/// The user's plan, given up on once `stopped`: a model can be quiet for
/// minutes, and stopping is right away.
pub struct Plan<K> {
    pub accounts: Arc<Accounts<K>>,
    pub stopped: Arc<AtomicBool>,
}

/// What the thread that asks has heard.
enum Heard {
    Words(String),
    End(Result<Thought, Failure>),
}

impl<K: Keyring + 'static> Thinks for Plan<K> {
    fn think(
        &self,
        question: &Question<'_>,
        said: &mut dyn FnMut(&str) -> bool,
    ) -> Result<Thought, Failure> {
        let (hears, heard) = mpsc::channel();
        let (accounts, body) = (Arc::clone(&self.accounts), body(question));
        thread::spawn(move || {
            let thought = asked(&accounts, &body, &mut |words| {
                hears.send(Heard::Words(words.to_string())).is_ok()
            });
            // Nobody hears it once the turn is stopped.
            let _ = hears.send(Heard::End(thought));
        });
        while !self.stopped.load(Ordering::Relaxed) {
            match heard.recv_timeout(LOOK_EVERY) {
                Ok(Heard::Words(words)) => {
                    if !said(&words) {
                        break;
                    }
                }
                Ok(Heard::End(thought)) => return thought,
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => {
                    return Err(Failure::Unreachable("asking it broke".into()));
                }
            }
        }
        Ok(Thought::default())
    }
}

/// Asks OpenAI `body`.
fn asked<K: Keyring>(
    accounts: &Accounts<K>,
    body: &Value,
    said: &mut dyn FnMut(&str) -> bool,
) -> Result<Thought, Failure> {
    let token = accounts.token()?;
    let (http, endpoints) = accounts.openai();
    let events = http.stream(&endpoints.responses, &token, body)?;
    thought(events, said)
}

/// The request for `question`. A plan's requests may keep nothing at OpenAI,
/// so the model's own reasoning comes back encrypted and is sent again.
fn body(question: &Question<'_>) -> Value {
    json!({
        "model": question.model,
        "instructions": question.instructions,
        "input": question.items,
        "tools": question.tools,
        "parallel_tool_calls": false,
        "include": ["reasoning.encrypted_content"],
        "store": false,
        "stream": true,
    })
}

/// Reads a thought off its event stream.
fn thought(events: impl BufRead, said: &mut dyn FnMut(&str) -> bool) -> Result<Thought, Failure> {
    let mut thought = Thought::default();
    for line in events.lines() {
        let line = line.map_err(|why| Failure::Unreachable(why.to_string()))?;
        // Each event's data names its type, so the `event:` lines say nothing
        // more.
        let Some(data) = line.strip_prefix("data:") else {
            continue;
        };
        let event: Value = serde_json::from_str(data)
            .map_err(|why| Failure::Refused(format!("its answer is not JSON: {why}")))?;
        match event["type"].as_str() {
            Some("response.output_text.delta") => {
                if !said(event["delta"].as_str().unwrap_or_default()) {
                    return Ok(thought);
                }
            }
            Some("response.output_item.done") => thought.items.push(event["item"].clone()),
            Some("response.completed") => {
                thought.asked = event["response"]["usage"]["input_tokens"]
                    .as_u64()
                    .unwrap_or_default();
                return Ok(thought);
            }
            Some("response.failed") => return Err(refusal(200, &event["response"]["error"])),
            Some("response.incomplete") => {
                return Err(Failure::Refused(format!(
                    "it stopped early: {}",
                    event["response"]["incomplete_details"]["reason"]
                        .as_str()
                        .unwrap_or("no reason")
                )));
            }
            Some("error") => return Err(refusal(200, &event)),
            // Reasoning and progress, which nothing shows.
            _ => {}
        }
    }
    Err(Failure::Unreachable("its answer broke off".into()))
}
