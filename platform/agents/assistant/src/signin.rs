//! Sign in with ChatGPT: OAuth in the user's browser, answered on a loopback
//! port, with PKCE.
//!
//! OpenAI gives this computer a client id on its first sign-in, which every
//! later one uses.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::{Duration, Instant};

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine as _;
use ring::rand::{SecureRandom, SystemRandom};
use serde_json::Value;
use sha2::{Digest, Sha256};

use domicile_host::uri::{percent_encoded, strictly_percent_decoded, UNRESERVED};

use crate::account::{Account, Install};
use crate::http::{Endpoints, Http};
use crate::Failure;

/// The client id of an app OpenAI has given none.
const NEW_CLIENT: &str = "dynamic_agent_client";

/// What the sign-in page calls the assistant.
const APP_NAME: &str = "Domicile";

/// What a token is for: the user's plan, in the Responses API.
const RESOURCE: &str = "https://api.openai.com/v1";

/// The scope that lets a token use the user's plan.
const USES_PLAN: &str = "chatgpt.tokens.use.direct";

const SCOPES: &str =
    "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";

/// How long the user has to sign in.
const LONGEST: Duration = Duration::from_secs(10 * 60);

/// How often a waiting sign-in looks for its answer, and for being canceled.
const LOOK_EVERY: Duration = Duration::from_millis(100);

/// The most of a request read from the browser.
const LONGEST_REQUEST: u64 = 16 * 1024;

/// A sign-in under way: the page to open, and what its answer must match.
pub struct SignIn {
    /// The page for the user to sign in on.
    pub url: String,
    listener: TcpListener,
    redirect: String,
    verifier: String,
    state: String,
    nonce: String,
    client: Option<String>,
}

impl SignIn {
    /// Starts one for `install`, listening for its answer.
    pub fn start(endpoints: &Endpoints, install: &Install) -> Result<SignIn, Failure> {
        let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(local)?;
        listener.set_nonblocking(true).map_err(local)?;
        let port = listener.local_addr().map_err(local)?.port();
        let redirect = format!("http://127.0.0.1:{port}/auth/callback");
        let (verifier, state, nonce) = (random(), random(), random());
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
        let host = install.host.as_str();
        let client = install.client.as_deref();
        let mut query = vec![
            ("response_type", "code"),
            ("client_id", client.unwrap_or(NEW_CLIENT)),
            ("redirect_uri", &redirect),
            ("scope", SCOPES),
            ("resource", RESOURCE),
            ("code_challenge", &challenge),
            ("code_challenge_method", "S256"),
            ("state", &state),
            ("nonce", &nonce),
            ("ext_agent_host_id", host),
        ];
        if client.is_none() {
            query.push(("agent_name_hint", APP_NAME));
        }
        let query: Vec<String> = query
            .into_iter()
            .map(|(name, value)| format!("{name}={}", percent_encoded(value, UNRESERVED)))
            .collect();
        Ok(SignIn {
            url: format!("{}?{}", endpoints.authorize, query.join("&")),
            listener,
            client: install.client.clone(),
            redirect,
            verifier,
            state,
            nonce,
        })
    }

    /// Waits for the user to sign in, until `canceled`; `None` then, or when
    /// they said no.
    pub fn finish(
        self,
        http: &Http,
        endpoints: &Endpoints,
        canceled: &AtomicBool,
    ) -> Result<Option<Account>, Failure> {
        let deadline = Instant::now() + LONGEST;
        while !canceled.load(Ordering::Relaxed) && Instant::now() < deadline {
            match self.listener.accept() {
                Ok((browser, _)) => match self.answered(browser) {
                    // Not the answer: a favicon, or another program guessing.
                    None => {}
                    Some(Came::No) => return Ok(None),
                    Some(Came::Code { code, client }) => {
                        return self.bought(http, endpoints, &code, client).map(Some);
                    }
                },
                Err(why) if why.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(LOOK_EVERY);
                }
                Err(why) => return Err(local(why)),
            }
        }
        Ok(None)
    }

    /// What `browser` brought back, telling the user they can go back.
    fn answered(&self, browser: TcpStream) -> Option<Came> {
        let target = target_of(&browser);
        let came = target.and_then(|target| self.came(&target));
        let page = match &came {
            None => {
                "HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\nconnection: close\r\n\r\n".into()
            }
            Some(came) => {
                let words = match came {
                    Came::Code { .. } => "You can close this page and go back to your desktop.",
                    Came::No => "You did not sign in. You can close this page.",
                };
                let body = format!(
                    "<!doctype html><meta charset=utf-8><title>Domicile</title><p>{words}</p>"
                );
                format!(
                    "HTTP/1.1 200 OK\r\ncontent-type: text/html; charset=utf-8\r\n\
                     content-length: {}\r\nconnection: close\r\n\r\n{body}",
                    body.len()
                )
            }
        };
        // The browser may be gone already; the sign-in stands either way.
        let _ = (&browser).write_all(page.as_bytes());
        came
    }

    /// What the request for `target` answers, if it answers this sign-in.
    fn came(&self, target: &str) -> Option<Came> {
        let query = target.strip_prefix("/auth/callback?")?;
        let field = |name: &str| {
            query.split('&').find_map(|field| {
                let (key, value) = field.split_once('=')?;
                let value = strictly_percent_decoded(&value.replace('+', " "))?;
                (key == name).then(|| String::from_utf8(value).ok())?
            })
        };
        if field("state")? != self.state {
            return None;
        }
        Some(match field("code") {
            Some(code) => Came::Code {
                code,
                client: field("client_id"),
            },
            None => Came::No,
        })
    }

    /// The account `code` buys.
    fn bought(
        &self,
        http: &Http,
        endpoints: &Endpoints,
        code: &str,
        client: Option<String>,
    ) -> Result<Account, Failure> {
        let client = client
            .or_else(|| self.client.clone())
            .ok_or_else(|| Failure::Refused("OpenAI: it gave this computer no client id".into()))?;
        let (status, answer) = http.form(
            &endpoints.token,
            &[
                ("grant_type", "authorization_code"),
                ("client_id", &client),
                ("code", code),
                ("code_verifier", &self.verifier),
                ("redirect_uri", &self.redirect),
                ("resource", RESOURCE),
            ],
        )?;
        if status != 200 {
            return Err(told(status, &answer));
        }
        let granted = answer["scope"].as_str().unwrap_or_default();
        if !granted.split(' ').any(|scope| scope == USES_PLAN) {
            return Err(Failure::Refused(
                "OpenAI: it did not let Domicile use your ChatGPT plan".into(),
            ));
        }
        let claims = claims(answer["id_token"].as_str().unwrap_or_default())
            .filter(|claims| claims["nonce"] == self.nonce.as_str() && claims["aud"] == *client)
            .ok_or_else(|| Failure::Refused("OpenAI: it answered another sign-in".into()))?;
        Account::from_answer(&client, claims["email"].as_str(), &answer)
    }
}

/// What the browser came back with.
enum Came {
    Code {
        code: String,
        client: Option<String>,
    },
    /// The user, or OpenAI, said no.
    No,
}

/// Why the token endpoint said no, in OAuth's words.
pub fn told(status: u16, answer: &Value) -> Failure {
    match (
        answer["error"].as_str(),
        answer["error_description"].as_str(),
    ) {
        (_, Some(why)) | (Some(why), None) => Failure::Refused(format!("OpenAI: {why}")),
        (None, None) => Failure::Refused(format!(
            "OpenAI: {}",
            answer["error"]["message"]
                .as_str()
                .map_or_else(|| format!("HTTP {status}"), str::to_string)
        )),
    }
}

/// An `id_token`'s claims. Its signature is not checked: it came straight
/// from OpenAI over TLS, which OpenID Connect allows in its place.
fn claims(token: &str) -> Option<Value> {
    let payload = token.split('.').nth(1)?;
    serde_json::from_slice(&URL_SAFE_NO_PAD.decode(payload).ok()?).ok()
}

/// What the browser asked for, from its request line.
fn target_of(browser: &TcpStream) -> Option<String> {
    browser.set_nonblocking(false).ok()?;
    browser
        .set_read_timeout(Some(Duration::from_secs(5)))
        .ok()?;
    let mut lines = BufReader::new(browser.take(LONGEST_REQUEST)).lines();
    let request = lines.next()?.ok()?;
    // The rest of the request, so closing doesn't reset the connection under
    // the answer.
    lines
        .map_while(Result::ok)
        .take_while(|line| !line.is_empty())
        .for_each(drop);
    let mut words = request.split(' ');
    (words.next() == Some("GET")).then_some(())?;
    words.next().map(str::to_string)
}

/// 32 random bytes, in base64url.
pub fn random() -> String {
    URL_SAFE_NO_PAD.encode(bytes::<32>())
}

/// `N` random bytes.
pub fn bytes<const N: usize>() -> [u8; N] {
    let mut bytes = [0; N];
    SystemRandom::new()
        .fill(&mut bytes)
        .expect("the kernel gives random bytes");
    bytes
}

fn local(why: std::io::Error) -> Failure {
    Failure::Refused(format!("this computer can't hear the sign-in: {why}"))
}
