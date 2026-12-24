//! OpenAI's Responses API, which OpenRouter speaks too.

use std::io::BufRead;

use serde_json::{json, Value};

use crate::http::events;
use crate::model::{Question, Thought};
use crate::Failure;

/// The request for `question`, over `items`. It may keep nothing at OpenAI,
/// which a plan's may not, so the model's own reasoning comes back encrypted
/// and is sent again.
pub fn body(model: &str, question: &Question<'_>, items: &[Value]) -> String {
    json!({
        "model": model,
        "instructions": question.instructions,
        "input": items,
        "tools": question.tools,
        "parallel_tool_calls": false,
        "include": ["reasoning.encrypted_content"],
        "store": false,
        "stream": true,
    })
    .to_string()
}

/// `items`, each of the model's with an id and a status, which OpenRouter
/// wants even of those another model said.
pub fn numbered(mut items: Vec<Value>) -> Vec<Value> {
    for (at, item) in items.iter_mut().enumerate() {
        let by_the_model = item["role"] == "assistant" || item["type"] == "function_call";
        if by_the_model && item["id"].is_null() {
            item["id"] = format!("item_{at}").into();
            item["status"] = "completed".into();
        }
    }
    items
}

/// Reads a thought off its event stream. `refused` says what an error in it
/// means.
pub fn thought(
    stream: impl BufRead,
    said: &mut dyn FnMut(&str) -> bool,
    refused: impl Fn(&Value) -> Failure,
) -> Result<Thought, Failure> {
    let mut thought = Thought::default();
    for event in events(stream) {
        let event = event?;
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
            Some("response.failed") => return Err(refused(&event["response"]["error"])),
            Some("response.incomplete") => {
                let why = event["response"]["incomplete_details"]["reason"]
                    .as_str()
                    .unwrap_or("no reason");
                return Err(refused(
                    &json!({"message": format!("it stopped early: {why}")}),
                ));
            }
            Some("error") => return Err(refused(&event)),
            // Reasoning and progress, which nothing shows.
            _ => {}
        }
    }
    Err(Failure::Unreachable("its answer broke off".into()))
}
