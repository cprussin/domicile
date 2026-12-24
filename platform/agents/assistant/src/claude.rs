//! Claude, over Anthropic's Messages API.

use std::io::BufRead;

use serde::Serialize;
use serde_json::value::RawValue;
use serde_json::{json, Value};

use crate::http::events;
use crate::model::{said as saying, text_of, Question, Thought};
use crate::Failure;

/// The API's version, and the betas [`body`] uses.
pub const HEADERS: [(&str, &str); 2] = [
    ("anthropic-version", "2026-10-21"),
    (
        "anthropic-beta",
        "thinking-binding-controls-2026-08-01,server-side-fallback-2026-07-01",
    ),
];

/// The most tokens an answer may take, thinking included.
const LONGEST_ANSWER: u32 = 32_000;

/// The models from before Claude decided itself how much to think, which
/// refuse to be told so.
const OLDER: [&str; 5] = [
    "claude-3",
    "claude-haiku-4",
    "claude-sonnet-4-5",
    "claude-opus-4-5",
    "claude-opus-4-1",
];

/// The models another one of Claude's steps in for when their safety checks
/// wrongly stop them.
const RESCUED: [&str; 3] = ["claude-fable-5", "claude-opus-5", "claude-sonnet-5-"];

#[derive(Serialize)]
struct Body {
    messages: Vec<Message>,
    #[serde(flatten)]
    rest: Value,
}

#[derive(Serialize)]
struct Message {
    role: &'static str,
    content: Vec<Block>,
}

#[derive(Serialize)]
#[serde(untagged)]
enum Block {
    Plain(Value),
    Call {
        #[serde(rename = "type")]
        kind: &'static str,
        id: String,
        name: Value,
        /// As the model wrote it, down to the order: its thinking is good
        /// only after the very same words.
        input: Box<RawValue>,
    },
}

/// The request for `question`, over `items`.
pub fn body(model: &str, question: &Question<'_>, items: &[Value]) -> String {
    let one_of = |models: &[&str]| models.iter().any(|start| model.starts_with(start));
    let mut body = json!({
        "model": model,
        "max_tokens": LONGEST_ANSWER,
        "system": question.instructions,
        // What was sent before costs a tenth when it is sent again.
        "cache_control": {"type": "ephemeral"},
        "stream": true,
    });
    if !question.tools.is_empty() {
        body["tools"] = question.tools.iter().map(tool).collect();
        body["tool_choice"] = json!({"type": "auto", "disable_parallel_tool_use": true});
    }
    if !one_of(&OLDER) {
        // Thinking is bound to all that came before it, and what is left out
        // of a long conversation changes that. Such thinking is dropped,
        // rather than the question refused.
        body["thinking"] = json!({
            "type": "adaptive",
            "block_binding": {"prefix_mismatch_behavior": "drop_block"},
        });
    }
    if one_of(&RESCUED) {
        body["fallbacks"] = "default".into();
    }
    let body = Body {
        messages: messages(items),
        rest: body,
    };
    serde_json::to_string(&body).expect("it is plain data")
}

/// A function as Claude takes it.
fn tool(tool: &Value) -> Value {
    json!({
        "name": tool["name"],
        "description": tool["description"],
        "input_schema": tool["parameters"],
    })
}

/// `items` as Claude's messages, one side's in a row put into one.
fn messages(items: &[Value]) -> Vec<Message> {
    let mut messages: Vec<Message> = Vec::new();
    for item in items {
        let (role, block) = match item["type"].as_str() {
            Some("message") if item["role"] == "assistant" => ("assistant", text(&text_of(item))),
            // One from the desktop says only what the user could have.
            Some("message") => ("user", text(&text_of(item))),
            Some("function_call") => (
                "assistant",
                Some(Block::Call {
                    kind: "tool_use",
                    id: id(&item["call_id"]),
                    name: item["name"].clone(),
                    input: input(item["arguments"].as_str().unwrap_or_default()),
                }),
            ),
            Some("function_call_output") => (
                "user",
                Some(Block::Plain(json!({
                    "type": "tool_result",
                    "tool_use_id": id(&item["call_id"]),
                    "content": outputs(&item["output"]),
                }))),
            ),
            _ => ("assistant", Some(Block::Plain(item["block"].clone()))),
        };
        if let Some(block) = block {
            match messages.last_mut() {
                Some(last) if last.role == role => last.content.push(block),
                _ => messages.push(Message {
                    role,
                    content: vec![block],
                }),
            }
        }
    }
    messages
}

/// A text block, which may not be blank.
fn text(text: &str) -> Option<Block> {
    (!text.trim().is_empty()).then(|| Block::Plain(json!({"type": "text", "text": text})))
}

/// `call_id` in the letters Claude takes, as another model may have picked
/// it.
fn id(call_id: &Value) -> String {
    call_id
        .as_str()
        .unwrap_or_default()
        .chars()
        .map(|letter| match letter {
            '-' | '_' | '0'..='9' | 'a'..='z' | 'A'..='Z' => letter,
            _ => '_',
        })
        .collect()
}

/// A call's `arguments`, or none where they are no object: the turn told the
/// model so.
fn input(arguments: &str) -> Box<RawValue> {
    serde_json::from_str::<Box<RawValue>>(arguments)
        .ok()
        .filter(|input| input.get().starts_with('{'))
        .unwrap_or_else(|| RawValue::from_string("{}".into()).expect("it is JSON"))
}

/// What a tool answered, as Claude's blocks.
fn outputs(output: &Value) -> Vec<Value> {
    let whole = output.as_str().map(|text| json!({"text": text}));
    output
        .as_array()
        .into_iter()
        .flatten()
        .chain(&whole)
        .filter_map(|part| match part["image_url"].as_str() {
            Some(url) => url
                .strip_prefix("data:")
                .and_then(|data| data.split_once(";base64,"))
                .map(|(kind, data)| {
                    json!({
                        "type": "image",
                        "source": {"type": "base64", "media_type": kind, "data": data},
                    })
                }),
            None => part["text"]
                .as_str()
                .filter(|text| !text.trim().is_empty())
                .map(|text| json!({"type": "text", "text": text})),
        })
        .collect()
}

/// Reads a thought off its event stream.
pub fn thought(
    stream: impl BufRead,
    said: &mut dyn FnMut(&str) -> bool,
) -> Result<Thought, Failure> {
    let mut blocks: Vec<Value> = Vec::new();
    // Each call's input, as it is written.
    let mut inputs: Vec<String> = Vec::new();
    let mut asked = 0;
    let mut why = None;
    for event in events(stream) {
        let event = event?;
        match event["type"].as_str() {
            Some("message_start") => {
                let usage = &event["message"]["usage"];
                asked = [
                    "input_tokens",
                    "cache_read_input_tokens",
                    "cache_creation_input_tokens",
                ]
                .iter()
                .filter_map(|part| usage[part].as_u64())
                .sum();
            }
            Some("content_block_start") => {
                blocks.push(event["content_block"].clone());
                inputs.push(String::new());
            }
            Some("content_block_delta") => {
                let (Some(block), Some(input)) = (blocks.last_mut(), inputs.last_mut()) else {
                    return Err(Failure::Refused("Claude: it answered out of order".into()));
                };
                let delta = &event["delta"];
                match delta["type"].as_str() {
                    Some("text_delta") => {
                        append(block, "text", &delta["text"]);
                        if !said(delta["text"].as_str().unwrap_or_default()) {
                            return Ok(Thought::default());
                        }
                    }
                    Some("input_json_delta") => {
                        input.push_str(delta["partial_json"].as_str().unwrap_or_default());
                    }
                    Some("thinking_delta") => append(block, "thinking", &delta["thinking"]),
                    Some("signature_delta") => block["signature"] = delta["signature"].clone(),
                    _ => {}
                }
            }
            Some("message_delta") => {
                why = event["delta"]["stop_reason"].as_str().map(str::to_string)
            }
            Some("message_stop") => {
                return match why.as_deref() {
                    Some("end_turn" | "tool_use" | "stop_sequence") => Ok(Thought {
                        items: items(blocks, inputs),
                        asked,
                    }),
                    Some("refusal") => Err(Failure::Refused(
                        "Claude: its safety checks stopped it. Try saying it another way".into(),
                    )),
                    why => Err(Failure::Refused(format!(
                        "Claude: it stopped early: {}",
                        why.unwrap_or("no reason")
                    ))),
                };
            }
            Some("error") => {
                return Err(Failure::Refused(format!(
                    "Claude: {}",
                    event["error"]["message"].as_str().unwrap_or("it broke")
                )));
            }
            _ => {}
        }
    }
    Err(Failure::Unreachable("its answer broke off".into()))
}

fn append(block: &mut Value, field: &str, more: &Value) {
    let text = block[field].as_str().unwrap_or_default();
    block[field] = format!("{text}{}", more.as_str().unwrap_or_default()).into();
}

/// Claude's `blocks`, with its calls' `inputs`, as items.
fn items(blocks: Vec<Value>, inputs: Vec<String>) -> Vec<Value> {
    // Where another model stepped in, only the words before that still hold.
    let stepped_in = blocks
        .iter()
        .rposition(|block| block["type"] == "fallback")
        .unwrap_or_default();
    blocks
        .into_iter()
        .zip(inputs)
        .enumerate()
        .filter(|(at, (block, _))| *at >= stepped_in || block["type"] == "text")
        .map(|(_, (block, input))| match block["type"].as_str() {
            Some("text") => saying(block["text"].as_str().unwrap_or_default()),
            Some("tool_use") => json!({
                "type": "function_call",
                "call_id": block["id"],
                "name": block["name"],
                "arguments": if input.is_empty() { "{}".to_string() } else { input },
            }),
            _ => json!({"type": "reasoning", "block": block}),
        })
        .collect()
}
