//! Thinking with the models of a provider the user has an API key for.

#[expect(dead_code, reason = "shared with the other tests")]
mod stand_ins;

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

use domicile_assistant::account::Accounts;
use domicile_assistant::model::{Models, Question, Role, Thinks, Thought};
use domicile_assistant::provider::Provider;
use domicile_assistant::{watchdog, Failure};

use stand_ins::{calls, says, OpenAi, Pocket};

const PICTURE: &str = "data:image/png;base64,iVBO";

fn models(openai: &OpenAi, pocket: Pocket) -> Models<Pocket> {
    Models {
        accounts: Arc::new(Accounts::new(pocket, openai.endpoints.clone())),
        stopped: Arc::new(AtomicBool::new(false)),
    }
}

fn thinks(
    models: &Models<Pocket>,
    model: Option<&str>,
    items: &[Value],
) -> (Result<Thought, Failure>, String) {
    let mut heard = String::new();
    let thought = models.think(
        &Question {
            role: Role::Works,
            model,
            instructions: "Be brief.",
            items,
            tools: &[json!({
                "type": "function", "name": "open", "description": "Opens it.",
                "parameters": {"type": "object"}, "strict": false,
            })],
        },
        &mut |words| {
            heard.push_str(words);
            true
        },
    );
    (thought, heard)
}

fn user(text: &str) -> Value {
    json!({"type": "message", "role": "user", "content": [{"type": "input_text", "text": text}]})
}

fn answers(id: &str, output: Value) -> Value {
    json!({"type": "function_call_output", "call_id": id, "output": output})
}

/// `events` as an event stream.
fn stream(events: &[Value]) -> String {
    events
        .iter()
        .map(|event| format!("event: x\ndata: {event}\n\n"))
        .collect()
}

/// Claude's stream for `blocks`, each with the deltas it comes in.
fn claude(blocks: &[(Value, &[Value])], why: &str) -> String {
    let mut events = vec![json!({"type": "message_start", "message": {"usage": {
        "input_tokens": 1, "cache_read_input_tokens": 20, "cache_creation_input_tokens": 300,
    }}})];
    for (at, (block, deltas)) in blocks.iter().enumerate() {
        events.push(json!({"type": "content_block_start", "index": at, "content_block": block}));
        for delta in *deltas {
            events.push(json!({"type": "content_block_delta", "index": at, "delta": delta}));
        }
        events.push(json!({"type": "content_block_stop", "index": at}));
    }
    events.push(json!({"type": "message_delta", "delta": {"stop_reason": why}}));
    events.push(json!({"type": "message_stop"}));
    stream(&events)
}

fn text(text: &str) -> Value {
    json!({"type": "text_delta", "text": text})
}

#[test]
fn claude_thinks_calls_and_gets_its_own_words_back_as_it_wrote_them() {
    let openai = OpenAi::started();
    let models = models(&openai, Pocket::with_keys(&[("claude", "sk-ant")]));
    openai.answers(
        200,
        claude(
            &[
                (
                    json!({"type": "thinking", "thinking": "", "signature": ""}),
                    &[json!({"type": "signature_delta", "signature": "s1"})],
                ),
                (
                    json!({"type": "text", "text": ""}),
                    &[text("On "), text("it.")],
                ),
                (
                    json!({"type": "tool_use", "id": "toolu_1", "name": "open", "input": {}}),
                    &[
                        json!({"type": "input_json_delta", "partial_json": "{\"url\": \"a.example\","}),
                        json!({"type": "input_json_delta", "partial_json": " \"doing\": \"Opening it\"}"}),
                    ],
                ),
            ],
            "tool_use",
        ),
    );
    let mut items = vec![user("Open it")];
    let (thought, heard) = thinks(&models, None, &items);
    let thought = thought.unwrap();
    assert_eq!(heard, "On it.");
    assert_eq!(thought.asked, 321);
    assert_eq!(thought.text(), "On it.");

    items.extend(thought.items);
    items.push(answers(
        "toolu_1",
        json!([{"type": "input_text", "text": "Opened"}, {"type": "input_image", "image_url": PICTURE}]),
    ));
    openai.answers(
        200,
        claude(
            &[(json!({"type": "text", "text": "Done."}), &[])],
            "end_turn",
        ),
    );
    thinks(&models, None, &items).0.unwrap();

    let [first, second] = openai.asked().try_into().expect("two questions");
    assert_eq!(
        (first.path.as_str(), first.key.as_deref()),
        ("/claude", Some("sk-ant"))
    );
    let asked = first.json();
    assert_eq!(asked["model"], "claude-opus-5-6");
    assert_eq!(asked["system"], "Be brief.");
    assert_eq!(asked["fallbacks"], "default");
    assert_eq!(asked["thinking"]["type"], "adaptive");
    assert_eq!(
        asked["tools"],
        json!([{"name": "open", "description": "Opens it.", "input_schema": {"type": "object"}}])
    );
    assert_eq!(
        second.json()["messages"],
        json!([
            {"role": "user", "content": [{"type": "text", "text": "Open it"}]},
            {"role": "assistant", "content": [
                {"type": "thinking", "thinking": "", "signature": "s1"},
                {"type": "text", "text": "On it."},
                {"type": "tool_use", "id": "toolu_1", "name": "open",
                 "input": {"url": "a.example", "doing": "Opening it"}},
            ]},
            {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_1", "content": [
                {"type": "text", "text": "Opened"},
                {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "iVBO"}},
            ]}]},
        ])
    );
    // Its thinking is good only after the very same words.
    assert!(second
        .body
        .contains(r#"{"url": "a.example", "doing": "Opening it"}"#));
}

#[test]
fn claude_goes_on_from_what_another_model_said_and_did() {
    let openai = OpenAi::started();
    let models = models(
        &openai,
        Pocket::with_keys(&[("claude", "k"), ("openai", "o")]),
    );
    openai.thinks(&[
        json!({"type": "reasoning", "id": "rs_1", "encrypted_content": "x"}),
        json!({"type": "function_call", "id": "fc_1", "call_id": "call.1", "name": "open", "arguments": "oops"}),
    ]);
    let mut items = vec![user("Open it")];
    items.extend(thinks(&models, Some("gpt-6-sol"), &items).0.unwrap().items);
    items.push(answers(
        "call.1",
        "It was stopped before it finished.".into(),
    ));
    items.push(user("Go on"));
    openai.answers(200, claude(&[], "end_turn"));
    thinks(&models, Some("claude"), &items).0.unwrap();
    openai.thinks(&[]);
    thinks(&models, Some("gpt-6-sol"), &items).0.unwrap();

    let [first, second, third] = openai.asked().try_into().expect("three questions");
    assert_eq!(first.token.as_deref(), Some("Bearer o"));
    assert_eq!(
        second.json()["messages"],
        json!([
            {"role": "user", "content": [{"type": "text", "text": "Open it"}]},
            {"role": "assistant", "content": [
                {"type": "tool_use", "id": "call_1", "name": "open", "input": {}},
            ]},
            {"role": "user", "content": [
                {"type": "tool_result", "tool_use_id": "call_1", "content": [
                    {"type": "text", "text": "It was stopped before it finished."},
                ]},
                {"type": "text", "text": "Go on"},
            ]},
        ])
    );
    // Its own goes back whole, but for the mark.
    assert_eq!(
        third.json()["input"][1],
        json!({"type": "reasoning", "id": "rs_1", "encrypted_content": "x"})
    );
}

#[test]
fn a_claude_that_stops_short_did_nothing() {
    let openai = OpenAi::started();
    let models = models(&openai, Pocket::with_keys(&[("claude", "k")]));
    let call = json!({"type": "tool_use", "id": "t", "name": "open", "input": {}});
    for why in ["refusal", "max_tokens"] {
        openai.answers(200, claude(&[(call.clone(), &[])], why));
        assert!(matches!(
            thinks(&models, None, &[user("Hi")]).0,
            Err(Failure::Refused(_))
        ));
    }
    // Another model stepped in after the call, which it never made.
    openai.answers(
        200,
        claude(
            &[
                (json!({"type": "text", "text": "So"}), &[]),
                (call, &[]),
                (json!({"type": "fallback", "from": {}, "to": {}}), &[]),
                (json!({"type": "text", "text": " what?"}), &[]),
            ],
            "end_turn",
        ),
    );
    let thought = thinks(&models, None, &[user("Hi")]).0.unwrap();
    assert_eq!(thought.text(), "So what?");
    assert_eq!(thought.items.len(), 3);
}

#[test]
fn an_older_claude_is_asked_without_what_it_does_not_know() {
    let openai = OpenAi::started();
    let models = models(&openai, Pocket::with_keys(&[("claude", "k")]));
    openai.answers(200, claude(&[], "end_turn"));
    thinks(&models, Some("claude-haiku-4-5"), &[user("Hi")])
        .0
        .unwrap();
    let asked = openai.asked()[0].json();
    assert_eq!(asked["model"], "claude-haiku-4-5");
    assert!(asked["thinking"].is_null() && asked["fallbacks"].is_null());
}

fn gemini(parts: &[Value], why: &str) -> String {
    let mut events: Vec<Value> = parts
        .iter()
        .map(|part| json!({"candidates": [{"content": {"role": "model", "parts": [part]}}]}))
        .collect();
    events.push(json!({
        "candidates": [{"finishReason": why}], "usageMetadata": {"promptTokenCount": 7},
    }));
    stream(&events)
}

#[test]
fn gemini_thinks_calls_and_gets_its_signatures_back() {
    let openai = OpenAi::started();
    let models = models(&openai, Pocket::with_keys(&[("gemini", "AIza")]));
    openai.answers(
        200,
        gemini(
            &[
                json!({"text": "hmm", "thought": true}),
                json!({"text": "On "}),
                json!({"text": "it."}),
                json!({"functionCall": {"id": "g1", "name": "open", "args": {"url": "a.example"}},
                       "thoughtSignature": "s1"}),
            ],
            "STOP",
        ),
    );
    let mut items = vec![
        user("Hi"),
        says("Hello"),
        calls("c0", "open", json!({})),
        answers("c0", "ok".into()),
    ];
    // Another model's.
    items[1]["from"] = "chatgpt".into();
    items[2]["from"] = "chatgpt".into();
    let (thought, heard) = thinks(&models, None, &items);
    let thought = thought.unwrap();
    assert_eq!((heard.as_str(), thought.asked), ("On it.", 7));
    items.extend(thought.items);
    items.push(answers(
        "g1",
        json!([{"type": "input_text", "text": "Opened"}, {"type": "input_image", "image_url": PICTURE}]),
    ));
    openai.answers(200, gemini(&[json!({"text": "Done."})], "STOP"));
    thinks(&models, None, &items).0.unwrap();

    let [first, second] = openai.asked().try_into().expect("two questions");
    assert_eq!(
        first.path,
        "/gemini/gemini%2Dpro%2Dlatest:streamGenerateContent?alt=sse"
    );
    assert_eq!(first.key.as_deref(), Some("AIza"));
    assert_eq!(
        first.json()["tools"],
        json!([{"functionDeclarations": [{
            "name": "open", "description": "Opens it.", "parametersJsonSchema": {"type": "object"},
        }]}])
    );
    assert_eq!(
        second.json()["contents"],
        json!([
            {"role": "user", "parts": [{"text": "Hi"}]},
            {"role": "model", "parts": [
                {"text": "Hello"},
                {"functionCall": {"id": "c0", "name": "open", "args": {}},
                 "thoughtSignature": "skip_thought_signature_validator"},
            ]},
            {"role": "user", "parts": [
                {"functionResponse": {"id": "c0", "name": "open", "response": {"output": "ok"}, "parts": []}},
            ]},
            {"role": "model", "parts": [
                {"text": "On it."},
                {"functionCall": {"id": "g1", "name": "open", "args": {"url": "a.example"}},
                 "thoughtSignature": "s1"},
            ]},
            {"role": "user", "parts": [{"functionResponse": {
                "id": "g1", "name": "open", "response": {"output": "Opened"},
                "parts": [{"inlineData": {"mimeType": "image/png", "data": "iVBO"}}],
            }}]},
        ])
    );
}

#[test]
fn a_gemini_that_stops_short_or_is_blocked_did_nothing() {
    let openai = OpenAi::started();
    let models = models(&openai, Pocket::with_keys(&[("gemini", "k")]));
    for answer in [
        gemini(
            &[json!({"functionCall": {"name": "open"}})],
            "MALFORMED_FUNCTION_CALL",
        ),
        stream(&[json!({"promptFeedback": {"blockReason": "SAFETY"}})]),
    ] {
        openai.answers(200, answer);
        assert!(matches!(
            thinks(&models, None, &[user("Hi")]).0,
            Err(Failure::Refused(_))
        ));
    }
}

#[test]
fn openrouter_gets_an_id_on_what_another_model_said() {
    let openai = OpenAi::started();
    let models = models(&openai, Pocket::with_keys(&[("openrouter", "or")]));
    let mut hello = says("Hello");
    hello["from"] = "chatgpt".into();
    openai.thinks(&[says("Hi")]);
    thinks(&models, Some("mistralai/some-model"), &[user("Hi"), hello])
        .0
        .unwrap();
    let asked = &openai.asked()[0];
    assert_eq!(asked.path, "/openrouter");
    assert_eq!(asked.token.as_deref(), Some("Bearer or"));
    assert_eq!(asked.json()["model"], "mistralai/some-model");
    assert_eq!(asked.json()["input"][1]["id"], "item_1");
    assert_eq!(asked.json()["input"][1]["status"], "completed");
}

#[test]
fn the_plan_goes_first_and_a_key_is_used_when_picked_or_alone() {
    let openai = OpenAi::started();
    let plan = Pocket::signed_in(3600);
    let models = models(&openai, plan);
    models
        .accounts
        .set_key(Provider::Openai, Some("sk"))
        .unwrap();
    openai.thinks(&[]);
    thinks(&models, None, &[user("Hi")]).0.unwrap();
    assert_eq!(openai.asked()[0].token.as_deref(), Some("Bearer token-1"));
    assert!(matches!(
        thinks(&models, Some("gemini-pro-latest"), &[user("Hi")]).0,
        Err(Failure::Key(_))
    ));
    models.accounts.set_key(Provider::Openai, None).unwrap();
    assert_eq!(models.accounts.keys(), Ok(vec![]));
}

#[test]
fn a_bad_key_says_so_and_a_busy_provider_is_asked_again() {
    let openai = OpenAi::started();
    let models = models(
        &openai,
        Pocket::with_keys(&[("claude", "k"), ("gemini", "g")]),
    );
    openai.answers(401, json!({"error": {"message": "invalid x-api-key"}}));
    assert_eq!(
        thinks(&models, None, &[user("Hi")]).0,
        Err(Failure::Key("Claude refused your API key".into()))
    );
    openai.answers(
        400,
        json!({"error": {"message": "API key not valid.", "details": [{"reason": "API_KEY_INVALID"}]}}),
    );
    assert_eq!(
        thinks(&models, Some("gemini"), &[user("Hi")]).0,
        Err(Failure::Key("Gemini refused your API key".into()))
    );
    openai.answers(529, json!({"error": {"message": "Overloaded"}}));
    openai.answers(200, claude(&[], "end_turn"));
    assert!(thinks(&models, None, &[user("Hi")]).0.is_ok());
}

#[test]
fn a_step_is_judged_by_a_small_model_from_the_same_place() {
    let openai = OpenAi::started();
    let models = models(
        &openai,
        Pocket::with_keys(&[("claude", "k"), ("openrouter", "or")]),
    );
    let allow = claude(
        &[(json!({"type": "text", "text": "ALLOW"}), &[])],
        "end_turn",
    );
    openai.answers(200, allow);
    let judged = |model| watchdog::allows(&models, model, &["Hi".into()], &[], "Run “ls”", &[]);
    assert!(judged(Some("claude-opus-5-6")));
    openai.thinks(&[says("ASK")]);
    assert!(!judged(Some("a/b")));
    let asked = openai.asked();
    assert_eq!(asked[0].json()["model"], "claude-haiku-5-5");
    assert_eq!(asked[1].json()["model"], "a/b");
}

/// Listens as OpenAI, and once asked answers a word and then writes a call that
/// never ends. Says over the channel when its listener hung up.
fn endless() -> (String, mpsc::Receiver<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").expect("a port");
    let url = format!("http://{}", listener.local_addr().expect("an address"));
    let (hung_up, hears) = mpsc::channel();
    thread::spawn(move || {
        let (mut client, _) = listener.accept().expect("a client");
        let mut asked = BufReader::new(client.try_clone().expect("a client"));
        let mut length = 0;
        loop {
            let mut line = String::new();
            asked.read_line(&mut line).expect("a header");
            match line.trim().to_ascii_lowercase().split_once(": ") {
                Some(("content-length", value)) => length = value.parse().expect("a length"),
                Some(_) => {}
                None if line.trim().is_empty() => break,
                None => {}
            }
        }
        asked
            .read_exact(&mut vec![0; length])
            .expect("the question");
        let word = json!({"type": "response.output_text.delta", "delta": "On it."});
        let more = json!({"type": "response.function_call_arguments.delta", "delta": "x"});
        let start = format!("HTTP/1.1 200 OK\r\n\r\ndata: {word}\n\n");
        client.write_all(start.as_bytes()).expect("it listens");
        while client
            .write_all(format!("data: {more}\n\n").as_bytes())
            .is_ok()
        {
            thread::sleep(Duration::from_millis(5));
        }
        let _ = hung_up.send(());
    });
    (url, hears)
}

#[test]
fn a_stopped_model_is_hung_up_on_whatever_it_is_writing() {
    let (url, hung_up) = endless();
    let mut endpoints = OpenAi::started().endpoints;
    endpoints.responses = url;
    let models = Models {
        accounts: Arc::new(Accounts::new(Pocket::signed_in(3600), endpoints)),
        stopped: Arc::new(AtomicBool::new(false)),
    };
    let thought = models.think(
        &Question {
            role: Role::Works,
            model: None,
            instructions: "Be brief.",
            items: &[user("Hi")],
            tools: &[],
        },
        &mut |_| {
            models.stopped.store(true, Ordering::Relaxed);
            true
        },
    );
    assert_eq!(thought, Ok(Thought::default()));
    hung_up
        .recv_timeout(Duration::from_secs(10))
        .expect("nobody reads on");
}

#[test]
fn a_conversation_too_long_for_a_model_is_told_apart() {
    let openai = OpenAi::started();
    let keys = [
        ("openai", "o"),
        ("claude", "k"),
        ("gemini", "g"),
        ("openrouter", "or"),
    ];
    let models = models(&openai, Pocket::with_keys(&keys));
    let failed = |model| thinks(&models, Some(model), &[user("Hi")]).0.unwrap_err();
    for (model, status, error) in [
        (
            "openai",
            400,
            json!({"code": "context_length_exceeded", "message": "Too much."}),
        ),
        (
            "claude",
            400,
            json!({"message": "prompt is too long: 208310 tokens > 200000 maximum"}),
        ),
        ("claude", 413, json!({"message": "Request too large"})),
        (
            "gemini",
            400,
            json!({"message": "The input token count (1200000) exceeds the maximum number of tokens allowed (1048576)."}),
        ),
        (
            "openrouter",
            400,
            json!({"message": "This endpoint's maximum context length is 131072 tokens. However, you requested about 200000 tokens"}),
        ),
    ] {
        openai.answers(status, json!({ "error": error }));
        let why = failed(model);
        assert!(matches!(why, Failure::TooLong(_)), "{model}: {why:?}");
    }
    // It can say so once it began to answer, too.
    let failure = json!({"type": "response.failed", "response": {
        "error": {"code": "context_length_exceeded", "message": "Too much."},
    }});
    openai.answers(200, stream(&[failure]));
    assert!(matches!(failed("openai"), Failure::TooLong(_)));
    openai.answers(400, json!({"error": {"message": "no such model"}}));
    assert!(matches!(failed("claude"), Failure::Refused(_)));
}
