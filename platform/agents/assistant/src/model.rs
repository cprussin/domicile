//! Thinking: the model behind the assistant, on the user's ChatGPT plan or
//! with an API key of theirs.
//!
//! The conversation is kept as OpenAI's Responses API items, which
//! [`crate::responses`] sends as they are. [`crate::claude`] and
//! [`crate::gemini`] put them in their own API's words, and what comes back
//! into items.

use std::io::BufRead;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

use crate::account::Accounts;
use crate::http::{events, Answer, Http};
use crate::keyring::Keyring;
use crate::provider::{Picked, Provider};
use crate::{claude, gemini, responses, Failure};

/// How often a question looks for being stopped.
const LOOK_EVERY: Duration = Duration::from_millis(100);

/// How often a provider that is too busy is asked in all.
const TRIES: u32 = 4;

/// The longest wait before asking it again. One that wants longer is said to
/// be out of use.
const LONGEST_WAIT: Duration = Duration::from_secs(60);

/// What a model is asked for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    /// To work the desk.
    Works,
    /// To judge a step of the one that does ([`crate::watchdog`]).
    Judges,
}

/// What a model is asked.
pub struct Question<'a> {
    pub role: Role,
    /// What the user picked to think with ([`Picked::read`]), if anything.
    pub model: Option<&'a str>,
    /// The rules it works by.
    pub instructions: &'a str,
    /// The conversation, as Responses API items.
    pub items: &'a [Value],
    /// The functions it may call, as the Responses API takes them.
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
            .map(text_of)
            .collect()
    }
}

/// The words of `message`, an item.
pub fn text_of(message: &Value) -> String {
    message["content"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|part| part["text"].as_str())
        .collect()
}

/// The item of a model saying `text`.
pub fn said(text: &str) -> Value {
    json!({
        "type": "message",
        "role": "assistant",
        "content": [{"type": "output_text", "text": text}],
    })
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

/// The models the user has, given up on once `stopped`: one can be quiet for
/// minutes, and stopping is right away.
pub struct Models<K> {
    pub accounts: Arc<Accounts<K>>,
    pub stopped: Arc<AtomicBool>,
}

/// Whose account a question goes to. The words and calls of one make sense to
/// all, its reasoning only to itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Payer {
    /// The user's ChatGPT plan.
    Plan,
    /// Their API key.
    Key(Provider),
}

impl Payer {
    /// What its items are marked with.
    const fn mark(self) -> &'static str {
        match self {
            Payer::Plan => "chatgpt",
            Payer::Key(provider) => provider.name(),
        }
    }
}

/// A question, put to one model.
struct Request {
    payer: Payer,
    url: String,
    body: String,
}

/// What the thread that asks has heard.
enum Heard {
    Words(String),
    End(Result<Thought, Failure>),
}

impl<K: Keyring + 'static> Thinks for Models<K> {
    fn think(
        &self,
        question: &Question<'_>,
        said: &mut dyn FnMut(&str) -> bool,
    ) -> Result<Thought, Failure> {
        let (hears, heard) = mpsc::channel();
        let request = self.request(question)?;
        let (accounts, stopped) = (Arc::clone(&self.accounts), Arc::clone(&self.stopped));
        thread::spawn(move || {
            let thought = asked(&accounts, &request, &stopped, &mut |words| {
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

impl<K: Keyring> Models<K> {
    /// `question`, for the model the user picked, or else for their plan or
    /// the first key they have.
    fn request(&self, question: &Question<'_>) -> Result<Request, Failure> {
        let signed_in = self.accounts.who()?.is_some();
        let picked = match question.model {
            Some(text) => Picked::read(text),
            None => Picked {
                provider: match (signed_in, self.accounts.keys()?.first()) {
                    (false, Some(provider)) => *provider,
                    _ => Provider::Openai,
                },
                model: None,
            },
        };
        let payer = match picked.provider {
            Provider::Openai if signed_in => Payer::Plan,
            provider => Payer::Key(provider),
        };
        let model = picked.model(question.role);
        let items = readable(question.items, payer);
        let endpoints = self.accounts.endpoints();
        let (url, body) = match picked.provider {
            Provider::Openai => (
                endpoints.responses.clone(),
                responses::body(model, question, &items),
            ),
            Provider::Openrouter => (
                endpoints.openrouter.clone(),
                responses::body(model, question, &responses::numbered(items)),
            ),
            Provider::Claude => (
                endpoints.claude.clone(),
                claude::body(model, question, &items),
            ),
            Provider::Gemini => (
                gemini::url(&endpoints.gemini, model),
                gemini::body(question, &items),
            ),
        };
        Ok(Request { payer, url, body })
    }
}

/// `items` as `payer` can read them: without another's reasoning, or the ids
/// another gave them.
fn readable(items: &[Value], payer: Payer) -> Vec<Value> {
    items
        .iter()
        .filter_map(|item| {
            let mut item = item.clone();
            let fields = item.as_object_mut()?;
            let its_own = match fields.remove("from") {
                Some(from) => from == payer.mark(),
                // The user's, or a tool's.
                None => return Some(item),
            };
            if !its_own {
                if fields["type"] == "reasoning" {
                    return None;
                }
                for own in ["id", "status", "signature"] {
                    fields.remove(own);
                }
            }
            Some(item)
        })
        .collect()
}

/// Asks `request`, and again while its provider is too busy.
fn asked<K: Keyring>(
    accounts: &Accounts<K>,
    request: &Request,
    stopped: &AtomicBool,
    said: &mut dyn FnMut(&str) -> bool,
) -> Result<Thought, Failure> {
    let secret = match request.payer {
        Payer::Plan => accounts.token()?,
        Payer::Key(provider) => accounts.key(provider)?,
    };
    let headers = headers(request.payer, &secret);
    let mut tries = 1;
    let stream = loop {
        match sent(accounts.http(), request, &headers)? {
            Answer::Events(stream) => break stream,
            Answer::Refused(refusal) => {
                let wait = refusal.wait.unwrap_or(Duration::from_secs(1 << tries));
                let worth_it = request.payer != Payer::Plan
                    && refusal.busy()
                    && tries < TRIES
                    && wait <= LONGEST_WAIT;
                if !worth_it || !slept(wait, stopped) {
                    return Err(refused(request.payer, refusal.status, &refusal.error));
                }
                tries += 1;
            }
        }
    };
    // All it writes is paid for, its thinking and its calls too, so once stopped
    // it is hung up on whatever comes next.
    let events = events(stream).take_while(|_| !stopped.load(Ordering::Relaxed));
    let thought = match request.payer {
        Payer::Plan | Payer::Key(Provider::Openai | Provider::Openrouter) => {
            responses::thought(events, said, |error| refused(request.payer, 200, error))
        }
        Payer::Key(Provider::Claude) => claude::thought(events, said),
        Payer::Key(Provider::Gemini) => gemini::thought(events, said),
    };
    if stopped.load(Ordering::Relaxed) {
        return Ok(Thought::default());
    }
    let mut thought = thought?;
    for item in &mut thought.items {
        item["from"] = request.payer.mark().into();
    }
    Ok(thought)
}

fn sent(
    http: &Http,
    request: &Request,
    headers: &[(&str, String)],
) -> Result<Answer<impl BufRead>, Failure> {
    http.stream(&request.url, headers, &request.body)
}

/// Waits `time`, answering whether nobody `stopped` it.
fn slept(time: Duration, stopped: &AtomicBool) -> bool {
    let mut left = time;
    while !left.is_zero() && !stopped.load(Ordering::Relaxed) {
        let step = left.min(LOOK_EVERY);
        thread::sleep(step);
        left -= step;
    }
    left.is_zero()
}

/// What tells `payer`'s provider who asks.
fn headers(payer: Payer, secret: &str) -> Vec<(&'static str, String)> {
    match payer {
        Payer::Plan | Payer::Key(Provider::Openai | Provider::Openrouter) => {
            vec![("authorization", format!("Bearer {secret}"))]
        }
        Payer::Key(Provider::Claude) => {
            let mut headers = vec![("x-api-key", secret.to_string())];
            headers.extend(
                claude::HEADERS
                    .iter()
                    .map(|(name, value)| (*name, value.to_string())),
            );
            headers
        }
        Payer::Key(Provider::Gemini) => vec![("x-goog-api-key", secret.to_string())],
    }
}

/// What a provider's error says when the conversation is more than its model
/// takes, for those with no code for it.
const TOO_LONG: [&str; 4] = [
    // Claude
    "prompt is too long",
    // Gemini
    "exceeds the maximum number of tokens",
    // OpenRouter, for the providers it picks
    "maximum context length",
    "exceeds the context window",
];

/// Whether `error`, with `status`, is about how long the conversation is.
fn is_too_long(status: u16, error: &Value) -> bool {
    status == 413
        || error["code"] == "context_length_exceeded"
        || error["message"]
            .as_str()
            .is_some_and(|message| TOO_LONG.iter().any(|says| message.contains(says)))
}

/// What `payer`'s `error`, with `status`, means.
fn refused(payer: Payer, status: u16, error: &Value) -> Failure {
    let why = || {
        error["message"]
            .as_str()
            .map_or_else(|| format!("HTTP {status}"), str::to_string)
    };
    let refused = |why| match is_too_long(status, error) {
        true => Failure::TooLong(why),
        false => Failure::Refused(why),
    };
    match payer {
        Payer::Plan if status == 401 => Failure::SignedOut,
        Payer::Plan if error["code"] == "subscription_sharing_usage_limit_exceeded" => {
            Failure::LimitReached
        }
        Payer::Plan => refused(format!("OpenAI: {}", why())),
        Payer::Key(provider) => {
            // Google answers a bad key as a bad request.
            let bad_key = status == 401
                || error["details"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .any(|detail| detail["reason"] == "API_KEY_INVALID");
            match bad_key {
                true => Failure::Key(format!("{} refused your API key", provider.name())),
                false => refused(format!("{}: {}", provider.name(), why())),
            }
        }
    }
}
