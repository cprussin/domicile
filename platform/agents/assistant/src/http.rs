//! HTTPS to OpenAI.

use std::io::{BufRead, BufReader, Read};
use std::time::Duration;

use serde_json::Value;

use crate::Failure;

/// Where OpenAI is.
#[derive(Debug, Clone)]
pub struct Endpoints {
    /// The page the user signs in on.
    pub authorize: String,
    /// Where a sign-in's code, and later its refresh token, buys a token.
    pub token: String,
    /// Where signing out ends the sign-in.
    pub revoke: String,
    /// The Responses API.
    pub responses: String,
}

impl Endpoints {
    /// OpenAI's own.
    pub fn openai() -> Endpoints {
        Endpoints {
            authorize: "https://auth.openai.com/api/accounts/authorize".into(),
            token: "https://auth.openai.com/api/accounts/oauth/token".into(),
            revoke: "https://auth.openai.com/api/accounts/oauth/revoke".into(),
            responses: "https://api.openai.com/v1/responses".into(),
        }
    }
}

/// The most of an answer read whole.
const LONGEST_ANSWER: u64 = 1024 * 1024;

/// How long OpenAI may say nothing in the middle of an answer. Long, as a
/// model can think for minutes.
const LONGEST_SILENCE: Duration = Duration::from_secs(5 * 60);

/// The client every request goes through.
pub struct Http(ureq::Agent);

impl Default for Http {
    fn default() -> Http {
        Http(
            ureq::Agent::config_builder()
                .http_status_as_error(false)
                .timeout_connect(Some(Duration::from_secs(15)))
                .timeout_recv_response(Some(LONGEST_SILENCE))
                .max_redirects(0)
                .build()
                .into(),
        )
    }
}

impl Http {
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

    /// Posts `body` with `token`, answering the lines of the event stream it
    /// starts.
    pub fn stream(&self, url: &str, token: &str, body: &Value) -> Result<impl BufRead, Failure> {
        let mut answer = self
            .0
            .post(url)
            .header("authorization", format!("Bearer {token}"))
            .header("accept", "text/event-stream")
            .header("content-type", "application/json")
            .send(body.to_string())
            .map_err(unreachable)?;
        match answer.status().as_u16() {
            200 => Ok(BufReader::new(answer.into_body().into_reader())),
            status => {
                let mut body = String::new();
                answer
                    .body_mut()
                    .as_reader()
                    .take(LONGEST_ANSWER)
                    .read_to_string(&mut body)
                    .map_err(unreachable)?;
                let error = serde_json::from_str::<Value>(&body).unwrap_or_default();
                Err(refusal(status, &error["error"]))
            }
        }
    }
}

/// What OpenAI's `error` with `status` means.
pub fn refusal(status: u16, error: &Value) -> Failure {
    let code = error["code"].as_str().unwrap_or_default();
    match (status, code) {
        (401, _) => Failure::SignedOut,
        (_, "subscription_sharing_usage_limit_exceeded") => Failure::LimitReached,
        _ => Failure::Refused(
            error["message"]
                .as_str()
                .map_or_else(|| format!("HTTP {status}"), str::to_string),
        ),
    }
}

fn unreachable(why: impl std::fmt::Display) -> Failure {
    Failure::Unreachable(why.to_string())
}
