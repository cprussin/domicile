//! Gemini, over Google's `generateContent` API.

use std::io::BufRead;

use percent_encoding::NON_ALPHANUMERIC;
use serde_json::{json, Value};

use domicile_host::uri::percent_encoded;

use crate::http::events;
use crate::model::{said as saying, text_of, Question, Thought};
use crate::signin::random;
use crate::Failure;

/// Stands for the signature of a call another model made: Gemini wants one
/// on each.
const NOT_ITS_OWN: &str = "skip_thought_signature_validator";

/// Where `model` answers in a stream, under `models`.
pub fn url(models: &str, model: &str) -> String {
    format!(
        "{models}/{}:streamGenerateContent?alt=sse",
        percent_encoded(model, NON_ALPHANUMERIC)
    )
}

/// The request for `question`, over `items`.
pub fn body(question: &Question<'_>, items: &[Value]) -> String {
    let mut body = json!({
        "systemInstruction": {"parts": [{"text": question.instructions}]},
        "contents": contents(items),
    });
    if !question.tools.is_empty() {
        let tools: Vec<Value> = question.tools.iter().map(tool).collect();
        body["tools"] = json!([{"functionDeclarations": tools}]);
    }
    body.to_string()
}

/// A function as Gemini takes it.
fn tool(tool: &Value) -> Value {
    json!({
        "name": tool["name"],
        "description": tool["description"],
        "parametersJsonSchema": tool["parameters"],
    })
}

/// `items` as Gemini's contents, one side's in a row put into one.
fn contents(items: &[Value]) -> Vec<Value> {
    let mut contents: Vec<(&str, Vec<Value>)> = Vec::new();
    for item in items {
        let (role, part) = match item["type"].as_str() {
            Some("message") if item["role"] == "assistant" => (
                "model",
                signed(json!({"text": text_of(item)}), &item["signature"]),
            ),
            // One from the desktop says only what the user could have.
            Some("message") => ("user", json!({"text": text_of(item)})),
            Some("function_call") => ("model", call(item)),
            _ => ("user", output(item, items)),
        };
        match contents.last_mut() {
            Some((last, parts)) if *last == role => parts.push(part),
            _ => contents.push((role, vec![part])),
        }
    }
    contents
        .into_iter()
        .map(|(role, parts)| json!({"role": role, "parts": parts}))
        .collect()
}

fn signed(mut part: Value, signature: &Value) -> Value {
    if !signature.is_null() {
        part["thoughtSignature"] = signature.clone();
    }
    part
}

fn call(item: &Value) -> Value {
    let arguments = item["arguments"].as_str().unwrap_or_default();
    let part = json!({
        "functionCall": {
            "id": item["call_id"],
            "name": item["name"],
            "args": serde_json::from_str(arguments)
                .ok()
                .filter(Value::is_object)
                .unwrap_or_else(|| json!({})),
        },
    });
    // Only its own have a signature, or are known to have none.
    signed(
        part,
        &item
            .get("signature")
            .cloned()
            .unwrap_or_else(|| NOT_ITS_OWN.into()),
    )
}

/// What a tool answered to one of the calls in `items`.
fn output(item: &Value, items: &[Value]) -> Value {
    let name = items
        .iter()
        .find(|call| call["type"] == "function_call" && call["call_id"] == item["call_id"])
        .map(|call| call["name"].clone());
    let parts = item["output"].as_array();
    let text = match item["output"].as_str() {
        Some(text) => text.to_string(),
        None => parts
            .into_iter()
            .flatten()
            .filter_map(|part| part["text"].as_str())
            .collect::<Vec<_>>()
            .join("\n"),
    };
    let pictures: Vec<Value> = parts
        .into_iter()
        .flatten()
        .filter_map(|part| part["image_url"].as_str()?.strip_prefix("data:"))
        .filter_map(|data| data.split_once(";base64,"))
        .map(|(kind, data)| json!({"inlineData": {"mimeType": kind, "data": data}}))
        .collect();
    json!({
        "functionResponse": {
            "id": item["call_id"],
            "name": name,
            "response": {"output": text},
            "parts": pictures,
        },
    })
}

/// Reads a thought off its event stream.
pub fn thought(
    stream: impl BufRead,
    said: &mut dyn FnMut(&str) -> bool,
) -> Result<Thought, Failure> {
    let mut thought = Thought::default();
    let mut why = None;
    for event in events(stream) {
        let event = event?;
        if let Some(message) = event["error"]["message"].as_str() {
            return Err(Failure::Refused(format!("Gemini: {message}")));
        }
        if let Some(reason) = event["promptFeedback"]["blockReason"].as_str() {
            return Err(Failure::Refused(format!(
                "Gemini: it was blocked: {reason}"
            )));
        }
        if let Some(asked) = event["usageMetadata"]["promptTokenCount"].as_u64() {
            thought.asked = asked;
        }
        let candidate = &event["candidates"][0];
        for part in candidate["content"]["parts"]
            .as_array()
            .into_iter()
            .flatten()
        {
            let signature = &part["thoughtSignature"];
            if part["functionCall"].is_object() {
                thought.items.push(called(&part["functionCall"], signature));
            } else if let (Some(text), false) = (part["text"].as_str(), part["thought"] == true) {
                if !text.is_empty() && !said(text) {
                    return Ok(Thought::default());
                }
                says(&mut thought.items, text, signature);
            }
        }
        if let Some(reason) = candidate["finishReason"].as_str() {
            why = Some(reason.to_string());
        }
    }
    match why.as_deref() {
        Some("STOP") => Ok(thought),
        Some(why) => Err(Failure::Refused(format!("Gemini: it stopped early: {why}"))),
        None => Err(Failure::Unreachable("its answer broke off".into())),
    }
}

/// Adds `text` to `items`: to the words before it, unless either is signed,
/// as a signature is good only on the very part it came with.
fn says(items: &mut Vec<Value>, text: &str, signature: &Value) {
    match items.last_mut() {
        Some(last)
            if last["type"] == "message" && last["signature"].is_null() && signature.is_null() =>
        {
            *last = saying(&(text_of(last) + text));
        }
        _ if text.is_empty() && signature.is_null() => {}
        _ => {
            let mut item = saying(text);
            if !signature.is_null() {
                item["signature"] = signature.clone();
            }
            items.push(item);
        }
    }
}

fn called(call: &Value, signature: &Value) -> Value {
    let id = match call["id"].as_str() {
        Some(id) if !id.is_empty() => id.to_string(),
        _ => format!("call_{}", random()),
    };
    let arguments = match &call["args"] {
        Value::Null => json!({}),
        arguments => arguments.clone(),
    };
    json!({
        "type": "function_call",
        "call_id": id,
        "name": call["name"],
        "arguments": arguments.to_string(),
        "signature": signature,
    })
}
