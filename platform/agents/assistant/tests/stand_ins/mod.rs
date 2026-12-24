//! Stand-ins for what the assistant reaches: OpenAI, the keyring and the
//! desk's tools.

use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use domicile_assistant::desk::{Outcome, Step, Works};
use domicile_assistant::http::Endpoints;
use domicile_assistant::keyring::Keyring;
use domicile_assistant::phone::PickUp;
use domicile_assistant::Failure;
use domicile_host::screenshot;

/// How long anything a test waits for gets.
const PATIENCE: Duration = Duration::from_secs(10);

/// Waits until `found` finds something.
pub fn until<T>(what: &str, mut found: impl FnMut() -> Option<T>) -> T {
    let deadline = Instant::now() + PATIENCE;
    loop {
        if let Some(found) = found() {
            return found;
        }
        assert!(Instant::now() < deadline, "never: {what}");
        thread::sleep(Duration::from_millis(5));
    }
}

/// A request OpenAI got.
#[derive(Debug, Clone)]
pub struct Asked {
    pub path: String,
    pub token: Option<String>,
    /// The API key of one that has no token.
    pub key: Option<String>,
    pub body: String,
}

impl Asked {
    pub fn json(&self) -> Value {
        serde_json::from_str(&self.body).expect("the body is JSON")
    }
}

/// OpenAI, and the other providers, answering each request with the next of its answers.
#[derive(Clone)]
pub struct OpenAi {
    pub endpoints: Endpoints,
    asked: Arc<Mutex<Vec<Asked>>>,
    answers: Arc<Mutex<VecDeque<(u16, String)>>>,
}

impl OpenAi {
    pub fn started() -> OpenAi {
        let listener = TcpListener::bind("127.0.0.1:0").expect("a port");
        let at = format!("http://{}", listener.local_addr().expect("an address"));
        let openai = OpenAi {
            endpoints: Endpoints {
                authorize: format!("{at}/authorize"),
                token: format!("{at}/token"),
                revoke: format!("{at}/revoke"),
                responses: format!("{at}/responses"),
                live: String::new(),
                openrouter: format!("{at}/openrouter"),
                claude: format!("{at}/claude"),
                gemini: format!("{at}/gemini"),
            },
            asked: Arc::default(),
            answers: Arc::default(),
        };
        let serving = openai.clone();
        thread::spawn(move || {
            for client in listener.incoming() {
                let serving = serving.clone();
                thread::spawn(move || serving.serve(client.expect("a client")));
            }
        });
        openai
    }

    pub fn answers(&self, status: u16, body: impl ToString) {
        self.answers
            .lock()
            .unwrap()
            .push_back((status, body.to_string()));
    }

    /// Answers a thought of `items`, its words coming first.
    pub fn thinks(&self, items: &[Value]) {
        let mut events = String::new();
        for item in items {
            if item["type"] == "message" {
                let delta = json!({
                    "type": "response.output_text.delta",
                    "delta": item["content"][0]["text"],
                });
                events += &format!("event: x\ndata: {delta}\n\n");
            }
            let done = json!({"type": "response.output_item.done", "item": item});
            events += &format!("data: {done}\n\n");
        }
        let completed =
            json!({"type": "response.completed", "response": {"usage": {"input_tokens": 9}}});
        events += &format!("data: {completed}\n\n");
        self.answers(200, events);
    }

    /// Whether every answer it had was taken.
    pub fn has_answered(&self) -> bool {
        self.answers.lock().unwrap().is_empty()
    }

    pub fn asked(&self) -> Vec<Asked> {
        self.asked.lock().unwrap().clone()
    }

    fn serve(&self, client: TcpStream) {
        let mut from = BufReader::new(client.try_clone().expect("a client"));
        loop {
            let mut first = String::new();
            if from.read_line(&mut first).unwrap_or(0) == 0 {
                return;
            }
            let (mut length, mut token, mut key) = (0, None, None);
            loop {
                let mut line = String::new();
                from.read_line(&mut line).expect("a header");
                let Some((name, value)) = line.trim().split_once(": ") else {
                    break;
                };
                match name.to_ascii_lowercase().as_str() {
                    "content-length" => length = value.parse().expect("a length"),
                    "authorization" => token = Some(value.to_string()),
                    "x-api-key" | "x-goog-api-key" => key = Some(value.to_string()),
                    _ => {}
                }
            }
            let mut body = vec![0; length];
            from.read_exact(&mut body).expect("a body");
            self.asked.lock().unwrap().push(Asked {
                path: first.split(' ').nth(1).expect("a path").to_string(),
                token,
                key,
                body: String::from_utf8(body).expect("text"),
            });
            // With no answer it thinks on, as a model can for minutes.
            let (status, body) = until_forever(|| self.answers.lock().unwrap().pop_front());
            let answer = format!(
                "HTTP/1.1 {status} X\r\ncontent-length: {}\r\n\r\n{body}",
                body.len()
            );
            if (&client).write_all(answer.as_bytes()).is_err() {
                return;
            }
        }
    }
}

fn until_forever<T>(mut found: impl FnMut() -> Option<T>) -> T {
    loop {
        if let Some(found) = found() {
            return found;
        }
        thread::sleep(Duration::from_millis(2));
    }
}

/// A keyring in memory.
#[derive(Clone, Default)]
pub struct Pocket(pub Arc<Mutex<Option<String>>>);

impl Pocket {
    /// One that keeps a sign-in whose token lasts `seconds` more.
    pub fn signed_in(seconds: u64) -> Pocket {
        let ends = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs()
            + seconds;
        let kept = json!({
            "install": {"host": "urn:uuid:1", "client": "oaiapp_1"},
            "account": {
                "client": "oaiapp_1", "email": "you@example.com",
                "token": "token-1", "ends": ends, "refresh": "refresh-1",
            },
        });
        Pocket(Arc::new(Mutex::new(Some(kept.to_string()))))
    }

    /// One that keeps these API keys, and no sign-in.
    pub fn with_keys(keys: &[(&str, &str)]) -> Pocket {
        let keys: serde_json::Map<String, Value> = keys
            .iter()
            .map(|(provider, key)| ((*provider).to_string(), (*key).into()))
            .collect();
        let kept = json!({
            "install": {"host": "urn:uuid:1", "client": null}, "account": null, "keys": keys,
        });
        Pocket(Arc::new(Mutex::new(Some(kept.to_string()))))
    }

    pub fn kept(&self) -> Value {
        let kept = self.0.lock().unwrap();
        serde_json::from_str(kept.as_deref().expect("something is kept")).unwrap()
    }
}

impl Keyring for Pocket {
    fn read(&self) -> Result<Option<String>, Failure> {
        Ok(self.0.lock().unwrap().clone())
    }

    fn write(&self, text: &str) -> Result<(), Failure> {
        *self.0.lock().unwrap() = Some(text.to_string());
        Ok(())
    }
}

/// The desk's tools, each answering `answer` once its steps are allowed.
#[derive(Clone, Default)]
pub struct Tools {
    /// What each start was let into the desk with.
    pub passes: Arc<Mutex<Vec<Option<String>>>>,
    /// What a tool asks about before it runs.
    pub steps: Vec<(&'static str, Step)>,
    pub answer: Value,
    pub ran: Arc<Mutex<Vec<(String, Value)>>>,
}

impl Tools {
    pub fn ran(&self) -> Vec<(String, Value)> {
        self.ran.lock().unwrap().clone()
    }
}

impl Works for Tools {
    fn guide(&self) -> &str {
        "Read windows first."
    }

    fn tools(&mut self) -> Result<Vec<Value>, Failure> {
        Ok([
            "list_windows",
            "browser_click",
            "exec",
            "browser_eval",
            "ask_to_use_desktop",
        ]
        .iter()
        .map(|name| {
            json!({
                "name": name,
                "description": "Does it.",
                "inputSchema": {"type": "object", "properties": {"window": {"type": "string"}}},
            })
        })
        .collect())
    }

    fn call(
        &mut self,
        tool: &str,
        arguments: &Value,
        allows: &mut dyn FnMut(&Step) -> bool,
    ) -> Result<Outcome, Failure> {
        for (_, step) in self.steps.iter().filter(|(on, _)| *on == tool) {
            if !allows(step) {
                return Ok(Outcome::refused("The user did not allow it."));
            }
        }
        self.ran
            .lock()
            .unwrap()
            .push((tool.to_string(), arguments.clone()));
        Ok(Outcome {
            content: vec![match self.answer.is_null() {
                true => json!({"type": "text", "text": "ok"}),
                false => self.answer.clone(),
            }],
            failed: false,
        })
    }
}

/// A PNG of a gray desktop.
pub fn picture() -> Vec<u8> {
    screenshot::encode(&screenshot::Shot {
        width: 2,
        height: 1,
        bgra: vec![128; 8],
    })
}

/// A phone nobody picks up.
pub fn no_phone() -> PickUp {
    Box::new(|| Err(Failure::Sound("there is none".into())))
}

/// The model saying `text`.
pub fn says(text: &str) -> Value {
    json!({"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": text}]})
}

/// The model calling `tool`.
pub fn calls(id: &str, tool: &str, arguments: Value) -> Value {
    json!({"type": "function_call", "call_id": id, "name": tool, "arguments": arguments.to_string()})
}
