//! Signing in with ChatGPT, and keeping it.

#[expect(dead_code, reason = "shared with the other tests")]
mod stand_ins;

use std::io::{Read, Write};
use std::net::TcpStream;
use std::sync::atomic::AtomicBool;
use std::thread;

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine as _;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use domicile_assistant::account::Accounts;
use domicile_assistant::signin::SignIn;
use domicile_assistant::Failure;

use stand_ins::{OpenAi, Pocket};

/// `query`'s `name`, percent-decoded.
fn field(query: &str, name: &str) -> Option<String> {
    let query = query.split_once('?').map_or(query, |(_, query)| query);
    query.split('&').find_map(|field| {
        let (key, value) = field.split_once('=')?;
        (key == name).then(|| {
            String::from_utf8(domicile_host::uri::percent_decoded(
                &value.replace('+', " "),
            ))
            .unwrap()
        })
    })
}

/// What the page answers a browser that opens `redirect` with `query`.
fn opens(redirect: &str, query: &str) -> String {
    let at = redirect.strip_prefix("http://").unwrap();
    let (host, path) = at.split_once('/').unwrap();
    let mut browser = TcpStream::connect(host).unwrap();
    write!(
        browser,
        "GET /{path}?{query} HTTP/1.1\r\nhost: {host}\r\n\r\n"
    )
    .unwrap();
    let mut answer = String::new();
    browser.read_to_string(&mut answer).unwrap();
    answer
}

fn id_token(nonce: &str) -> String {
    let claims = json!({"nonce": nonce, "aud": "oaiapp_1", "email": "you@example.com"});
    format!("e30.{}.sig", URL_SAFE_NO_PAD.encode(claims.to_string()))
}

fn granted(nonce: &str) -> Value {
    json!({
        "access_token": "token-1", "refresh_token": "refresh-1", "expires_in": 3600,
        "scope": "openid chatgpt.tokens.use.direct", "id_token": id_token(nonce),
    })
}

#[test]
fn the_first_sign_in_gets_this_computer_a_client_id_and_keeps_it() {
    let openai = OpenAi::started();
    let pocket = Pocket::default();
    let accounts = Accounts::new(pocket.clone(), openai.endpoints.clone());
    let sign_in = SignIn::start(&openai.endpoints, &accounts.install().unwrap()).unwrap();

    let url = sign_in.url.clone();
    assert!(url.starts_with(&openai.endpoints.authorize));
    let asked = |name: &str| field(&url, name).unwrap_or_else(|| panic!("no {name} in {url}"));
    assert_eq!(asked("client_id"), "dynamic_agent_client");
    assert_eq!(asked("agent_name_hint"), "Domicile");
    assert_eq!(asked("code_challenge_method"), "S256");
    assert_eq!(asked("resource"), "https://api.openai.com/v1");
    assert!(asked("ext_agent_host_id").starts_with("urn:uuid:"));
    assert!(asked("scope").contains("chatgpt.tokens.use.direct"));
    let redirect = asked("redirect_uri");
    assert!(redirect.starts_with("http://127.0.0.1:"), "{redirect}");

    openai.answers(200, granted(&asked("nonce")));
    let browser = thread::spawn({
        let (redirect, state) = (redirect.clone(), asked("state"));
        move || {
            // Another program's guess is no answer.
            let guess = opens(&redirect, "code=stolen&state=guess");
            assert!(guess.starts_with("HTTP/1.1 404"), "{guess}");
            opens(
                &redirect,
                &format!("code=c%2F1&client_id=oaiapp_1&state={state}"),
            )
        }
    });
    let account = sign_in
        .finish(
            accounts.openai().0,
            &openai.endpoints,
            &AtomicBool::new(false),
        )
        .unwrap()
        .expect("signed in");
    assert!(browser.join().unwrap().contains("go back to your desktop"));
    accounts.signed_in(account).unwrap();

    let [bought] = openai.asked().try_into().expect("one request");
    assert_eq!(bought.path, "/token");
    let sent = |name: &str| field(&bought.body, name);
    assert_eq!(sent("code").as_deref(), Some("c/1"));
    assert_eq!(sent("client_id").as_deref(), Some("oaiapp_1"));
    assert_eq!(sent("redirect_uri"), Some(redirect));
    let verifier = sent("code_verifier").unwrap();
    assert_eq!(
        URL_SAFE_NO_PAD.encode(Sha256::digest(verifier)),
        asked("code_challenge")
    );

    assert_eq!(accounts.who(), Ok(Some(Some("you@example.com".into()))));
    assert_eq!(accounts.token().as_deref(), Ok("token-1"));
    assert_eq!(pocket.kept()["install"]["client"], "oaiapp_1");
}

#[test]
fn a_later_sign_in_uses_the_client_id_and_the_same_computer() {
    let openai = OpenAi::started();
    let accounts = Accounts::new(Pocket::signed_in(3600), openai.endpoints.clone());
    let url = SignIn::start(&openai.endpoints, &accounts.install().unwrap())
        .unwrap()
        .url;
    assert_eq!(field(&url, "client_id").as_deref(), Some("oaiapp_1"));
    assert_eq!(
        field(&url, "ext_agent_host_id").as_deref(),
        Some("urn:uuid:1")
    );
    assert_eq!(field(&url, "agent_name_hint"), None);
}

/// What finishing says when the page comes back with `query` and OpenAI
/// answers `answer`, given the nonce.
fn finished(query: &str, answer: impl FnOnce(&str) -> Option<Value>) -> Result<bool, Failure> {
    let openai = OpenAi::started();
    let accounts = Accounts::new(Pocket::signed_in(3600), openai.endpoints.clone());
    let sign_in = SignIn::start(&openai.endpoints, &accounts.install().unwrap()).unwrap();
    let url = sign_in.url.clone();
    if let Some(answer) = answer(&field(&url, "nonce").unwrap()) {
        openai.answers(200, answer);
    }
    let query = format!("{query}&state={}", field(&url, "state").unwrap());
    let browser = thread::spawn(move || opens(&field(&url, "redirect_uri").unwrap(), &query));
    let finished = sign_in.finish(
        accounts.openai().0,
        &openai.endpoints,
        &AtomicBool::new(false),
    );
    browser.join().unwrap();
    finished.map(|account| account.is_some())
}

#[test]
fn a_user_who_says_no_is_not_signed_in() {
    assert_eq!(finished("error=access_denied", |_| None), Ok(false));
}

#[test]
fn an_answer_for_another_sign_in_or_without_the_plan_is_refused() {
    assert_eq!(finished("code=1", |nonce| Some(granted(nonce))), Ok(true));
    assert!(finished("code=1", |_| Some(granted("other"))).is_err());
    assert!(finished("code=1", |nonce| {
        let mut answer = granted(nonce);
        answer["scope"] = "openid".into();
        Some(answer)
    })
    .is_err());
}

#[test]
fn a_canceled_sign_in_ends() {
    let openai = OpenAi::started();
    let accounts = Accounts::new(Pocket::default(), openai.endpoints.clone());
    let sign_in = SignIn::start(&openai.endpoints, &accounts.install().unwrap()).unwrap();
    let finished = sign_in.finish(
        accounts.openai().0,
        &openai.endpoints,
        &AtomicBool::new(true),
    );
    assert!(finished.unwrap().is_none());
}

#[test]
fn a_token_running_out_is_renewed_once_and_the_new_refresh_token_kept() {
    let openai = OpenAi::started();
    let pocket = Pocket::signed_in(30);
    let accounts = Accounts::new(pocket.clone(), openai.endpoints.clone());
    openai.answers(
        200,
        json!({"access_token": "token-2", "refresh_token": "refresh-2", "expires_in": 3600}),
    );
    let tokens: Vec<_> = thread::scope(|scope| {
        let asking: Vec<_> = (0..4).map(|_| scope.spawn(|| accounts.token())).collect();
        asking.into_iter().map(|one| one.join().unwrap()).collect()
    });
    assert_eq!(tokens, vec![Ok("token-2".to_string()); 4]);
    let [renewed] = openai.asked().try_into().expect("one renewal");
    assert_eq!(
        field(&renewed.body, "refresh_token").as_deref(),
        Some("refresh-1")
    );
    let kept = pocket.kept();
    assert_eq!(kept["account"]["refresh"], "refresh-2");
    assert_eq!(kept["account"]["email"], "you@example.com");
}

#[test]
fn a_sign_in_openai_ended_is_forgotten_and_one_it_cannot_renew_now_is_not() {
    for (status, error, left) in [
        (400, "invalid_grant", None),
        (503, "busy", Some("refresh-1")),
    ] {
        let openai = OpenAi::started();
        let pocket = Pocket::signed_in(30);
        let accounts = Accounts::new(pocket.clone(), openai.endpoints.clone());
        openai.answers(status, json!({ "error": error }));
        let refused = accounts.token().unwrap_err();
        assert_eq!(refused == Failure::SignedOut, left.is_none(), "{refused}");
        assert_eq!(pocket.kept()["account"]["refresh"].as_str(), left);
    }
}

#[test]
fn signing_out_forgets_the_user_even_when_openai_cannot_be_told() {
    for status in [200, 500] {
        let openai = OpenAi::started();
        let pocket = Pocket::signed_in(3600);
        let accounts = Accounts::new(pocket.clone(), openai.endpoints.clone());
        openai.answers(status, "{}");
        let account = accounts.sign_out().unwrap().unwrap();
        assert!(openai.asked().is_empty());
        assert_eq!(pocket.kept()["account"], Value::Null);
        assert_eq!(pocket.kept()["install"]["client"], "oaiapp_1");
        assert_eq!(accounts.who(), Ok(None));
        assert_eq!(accounts.revoke(&account).is_ok(), status == 200);
        assert_eq!(openai.asked()[0].path, "/revoke");
        assert!(matches!(accounts.sign_out(), Ok(None)));
    }
}
