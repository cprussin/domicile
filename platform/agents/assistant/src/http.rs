//! HTTPS to OpenAI and the other models' providers.

use std::io::{BufRead, BufReader, Read};
use std::time::Duration;

use serde_json::Value;

use crate::Failure;

/// Where everything is.
#[derive(Debug, Clone)]
pub struct Endpoints {
    /// The page the user signs in on.
    pub authorize: String,
    /// Where a sign-in's code, and later its refresh token, buys a token.
    pub token: String,
    /// Where signing out ends the sign-in.
    pub revoke: String,
    /// OpenAI's Responses API.
    pub responses: String,
    /// OpenAI's Live API.
    pub live: String,
    /// OpenRouter's.
    pub openrouter: String,
    /// Anthropic's Messages API.
    pub claude: String,
    /// Google's models, each with its methods under it.
    pub gemini: String,
}

impl Endpoints {
    /// The providers' own.
    pub fn real() -> Endpoints {
        Endpoints {
            authorize: "https://auth.openai.com/api/accounts/authorize".into(),
            token: "https://auth.openai.com/api/accounts/oauth/token".into(),
            revoke: "https://auth.openai.com/api/accounts/oauth/revoke".into(),
            responses: "https://api.openai.com/v1/responses".into(),
            live: "wss://api.openai.com/v1/live/sessions".into(),
            openrouter: "https://openrouter.ai/api/v1/responses".into(),
            claude: "https://api.anthropic.com/v1/messages".into(),
            gemini: "https://generativelanguage.googleapis.com/v1beta/models".into(),
        }
    }
}

/// The most of an answer read whole.
const LONGEST_ANSWER: u64 = 1024 * 1024;

/// How long a model may say nothing in the middle of an answer. Long, as a
/// model can think for minutes.
const LONGEST_SILENCE: Duration = Duration::from_secs(5 * 60);

/// The client every request goes through.
pub struct Http(ureq::Agent);

impl Default for Http {
    fn default() -> Http {
        Http::waiting(LONGEST_SILENCE)
    }
}

impl Http {
    /// One that gives up on an answer that says nothing for `silence`.
    fn waiting(silence: Duration) -> Http {
        Http(
            ureq::Agent::config_builder()
                .http_status_as_error(false)
                .timeout_connect(Some(Duration::from_secs(15)))
                .timeout_recv_response(Some(silence))
                .timeout_per_read(Some(silence))
                .max_redirects(0)
                .build()
                .into(),
        )
    }

    /// Posts `fields` as a form, answering the status and the JSON body.
    pub fn form(&self, url: &str, fields: &[(&str, &str)]) -> Result<(u16, Value), Failure> {
        let mut answer = self
            .0
            .post(url)
            .send_form(fields.iter().copied())
            .map_err(unreachable)?;
        let status = answer.status().as_u16();
        let body = answer
            .body_mut()
            .with_config()
            .limit(LONGEST_ANSWER)
            .read_to_vec()
            .map_err(unreachable)?;
        // A proxy's error page is no JSON: the status says what matters.
        Ok((status, serde_json::from_slice(&body).unwrap_or_default()))
    }

    /// Posts `body`, JSON, with `headers`, answering the event stream it
    /// starts.
    pub fn stream(
        &self,
        url: &str,
        headers: &[(&str, String)],
        body: &str,
    ) -> Result<Answer<impl BufRead>, Failure> {
        let mut request = self
            .0
            .post(url)
            .header("accept", "text/event-stream")
            .header("content-type", "application/json");
        for (name, value) in headers {
            request = request.header(*name, value);
        }
        let mut answer = request.send(body).map_err(unreachable)?;
        match answer.status().as_u16() {
            200 => Ok(Answer::Events(BufReader::new(
                answer.into_body().into_reader(),
            ))),
            status => {
                let wait = answer
                    .headers()
                    .get("retry-after")
                    .and_then(|seconds| seconds.to_str().ok()?.parse().ok())
                    .map(Duration::from_secs);
                let mut body = String::new();
                answer
                    .body_mut()
                    .as_reader()
                    .take(LONGEST_ANSWER)
                    .read_to_string(&mut body)
                    .map_err(unreachable)?;
                let error = serde_json::from_str::<Value>(&body).unwrap_or_default();
                Ok(Answer::Refused(Refusal {
                    status,
                    wait,
                    error: error["error"].clone(),
                }))
            }
        }
    }
}

/// What a request for an event stream got.
pub enum Answer<S> {
    Events(S),
    Refused(Refusal),
}

/// An answer that is an error.
#[derive(Debug)]
pub struct Refusal {
    pub status: u16,
    /// How long it asks to be left alone.
    pub wait: Option<Duration>,
    /// Its `error`, or null.
    pub error: Value,
}

impl Refusal {
    /// Whether asking again later could go better: not with an account that
    /// has nothing left to spend.
    pub fn busy(&self) -> bool {
        matches!(self.status, 429 | 503 | 529) && self.error["code"] != "insufficient_quota"
    }
}

/// The JSON each event of `stream` carries. An event's data names its type, so
/// its `event:` line says nothing more.
pub fn events(stream: impl BufRead) -> impl Iterator<Item = Result<Value, Failure>> {
    stream.lines().filter_map(|line| match line {
        Err(why) => Some(Err(unreachable(why))),
        Ok(line) => line
            .strip_prefix("data:")
            .map(str::trim)
            // How OpenRouter ends one.
            .filter(|data| *data != "[DONE]")
            .map(|data| {
                serde_json::from_str(data)
                    .map_err(|why| Failure::Refused(format!("The answer is not JSON: {why}")))
            }),
    })
}

/// A failure to reach whoever runs the model.
pub fn unreachable(why: impl std::fmt::Display) -> Failure {
    Failure::Unreachable(why.to_string())
}

#[cfg(test)]
mod tests {
    use std::io::Write;
    use std::net::TcpListener;
    use std::sync::mpsc;
    use std::thread;

    use super::*;

    /// A computer that slept has a connection nobody ends.
    #[test]
    fn an_answer_that_goes_quiet_for_too_long_is_given_up_on() {
        let listener = TcpListener::bind("127.0.0.1:0").expect("a port");
        let url = format!("http://{}", listener.local_addr().expect("an address"));
        thread::spawn(move || {
            let (mut client, _) = listener.accept().expect("a client");
            let mut line = String::new();
            let mut asked = BufReader::new(client.try_clone().expect("a client"));
            while asked.read_line(&mut line).expect("a header") > 2 {
                line.clear();
            }
            client
                .write_all(b"HTTP/1.1 200 OK\r\n\r\ndata: {}\n\n")
                .expect("it listens");
            // Says no more, and does not hang up.
            thread::park();
        });
        let (done, heard) = mpsc::channel();
        thread::spawn(move || {
            let http = Http::waiting(Duration::from_millis(200));
            let Ok(Answer::Events(stream)) = http.stream(&url, &[], "{}") else {
                panic!("it answers");
            };
            done.send(events(stream).take(2).collect::<Vec<_>>())
        });
        let heard = heard
            .recv_timeout(Duration::from_secs(10))
            .expect("it gives up");
        assert!(
            matches!(heard.as_slice(), [Ok(_), Err(Failure::Unreachable(_))]),
            "{heard:?}"
        );
    }
}
