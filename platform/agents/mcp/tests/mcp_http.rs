//! Tests for `domicile mcp --http`: Streamable HTTP, signed in with OAuth.

use std::collections::HashMap;
use std::io::{self, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicU64, AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use domicile_mcp::{
    serve_http, Agent, Answer, Grant, Limits, Ran, Said, Web, IDLE_MS, LET_GO_AFTER,
};
use domicile_protocol::AgentReach;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use test_noise::{damaged, each_seed, number, Random};

const VERIFIER: &str = "a-verifier-long-enough-to-be-a-real-one-0123456789";
const BACK: &str = "http://127.0.0.1:9/callback";

/// What the desk asked the user: the client, the site, the matching number
/// and where the answer goes.
type AskedUser = (String, String, String, Answer);

/// A server on a port of its own, its clock, and what it asked the user.
struct Desk {
    port: u16,
    now: Arc<AtomicU64>,
    asked: Arc<Mutex<Vec<AskedUser>>>,
    /// How many agents have been let go.
    gone: Arc<AtomicU8>,
    /// How many times the user was asked to let an agent in.
    admitted: Arc<AtomicU8>,
    /// The name each agent asked to be let in by, and its sign-in.
    names: Arc<Mutex<Vec<(String, String)>>>,
    /// What it said at debug.
    debugged: Arc<Mutex<Vec<String>>>,
}

/// What one request got back.
struct Got {
    status: u16,
    headers: HashMap<String, String>,
    body: String,
}

impl Got {
    /// The answer `answer` is.
    fn read(answer: &str) -> Got {
        let (head, body) = answer.split_once("\r\n\r\n").unwrap();
        let mut lines = head.lines();
        let status = lines
            .next()
            .unwrap()
            .split(' ')
            .nth(1)
            .unwrap()
            .parse()
            .unwrap();
        let headers = lines
            .filter_map(|line| line.split_once(": "))
            .map(|(name, value)| (name.to_ascii_lowercase(), value.to_string()))
            .collect();
        Got {
            status,
            headers,
            body: body.to_string(),
        }
    }

    fn json(&self) -> Value {
        serde_json::from_str(&self.body).unwrap()
    }
}

/// Lets an agent in to the whole desk and counts it out when it goes.
struct Counted(Arc<AtomicU8>);

impl Drop for Counted {
    fn drop(&mut self) {
        self.0.fetch_add(1, Ordering::SeqCst);
    }
}

fn desk() -> Desk {
    desk_letting_go_after(LET_GO_AFTER)
}

/// [`desk`], its agents letting go after `let_go_after` with no message.
fn desk_letting_go_after(let_go_after: Duration) -> Desk {
    desk_with(let_go_after, Limits::default())
}

/// [`desk`], its clients held to `limits`.
fn desk_limited(limits: Limits) -> Desk {
    desk_with(LET_GO_AFTER, limits)
}

fn desk_with(let_go_after: Duration, limits: Limits) -> Desk {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let now = Arc::new(AtomicU64::new(1_000));
    let asked = Arc::new(Mutex::new(Vec::new()));
    let gone = Arc::new(AtomicU8::new(0));
    let admitted = Arc::new(AtomicU8::new(0));
    let counter = AtomicU8::new(0);
    let debugged = Arc::new(Mutex::new(Vec::new()));
    let web = Web {
        listener,
        base: format!("http://127.0.0.1:{port}"),
        state: None,
        ask: Box::new({
            let asked = Arc::clone(&asked);
            move |client: &str, site: &str, matching: &str, answer: Answer| {
                asked.lock().unwrap().push((
                    client.to_string(),
                    site.to_string(),
                    matching.to_string(),
                    answer,
                ));
            }
        }),
        clock: Arc::new({
            let now = Arc::clone(&now);
            move || now.load(Ordering::SeqCst)
        }),
        random: Box::new(move || [counter.fetch_add(1, Ordering::SeqCst); 32]),
        sweep_every: Duration::from_millis(10),
        let_go_after,
        limits,
        debug: Box::new({
            let debugged = Arc::clone(&debugged);
            move |said: &str| debugged.lock().unwrap().push(said.to_string())
        }),
    };
    let gone_too = Arc::clone(&gone);
    let admitted_too = Arc::clone(&admitted);
    let names = Arc::new(Mutex::new(Vec::new()));
    let names_too = Arc::clone(&names);
    thread::spawn(move || {
        serve_http(web, move |sign_in: &str| {
            let sign_in = sign_in.to_string();
            let counted = Counted(Arc::clone(&gone_too));
            let admitted = Arc::clone(&admitted_too);
            let names = Arc::clone(&names_too);
            Agent::new(
                |_args: &[String]| -> io::Result<Ran> {
                    Ok(Ran {
                        success: true,
                        stdout: "[]".to_string(),
                        stderr: String::new(),
                    })
                },
                move |name: &str| {
                    admitted.fetch_add(1, Ordering::SeqCst);
                    names
                        .lock()
                        .unwrap()
                        .push((name.to_string(), sign_in.clone()));
                    let held = Counted(Arc::clone(&counted.0));
                    Ok(Grant {
                        session: 7,
                        reach: Box::new(|| AgentReach::Desk),
                        stopped: Box::new(move || {
                            let _ = &held;
                            false
                        }),
                        locked: Box::new(|| Ok(false)),
                        gone: Box::new(|| false),
                        did: Box::new(|_: &str| {}),
                    })
                },
            )
        })
        .unwrap();
    });
    Desk {
        port,
        now,
        asked,
        gone,
        admitted,
        names,
        debugged,
    }
}

impl Desk {
    fn ask(&self, method: &str, path: &str, headers: &[(&str, &str)], body: &str) -> Got {
        let mut stream = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        let request = self.request(method, path, headers, body);
        stream.write_all(request.as_bytes()).unwrap();
        let mut answer = String::new();
        stream.read_to_string(&mut answer).unwrap();
        Got::read(&answer)
    }

    /// A request as sent.
    fn request(&self, method: &str, path: &str, headers: &[(&str, &str)], body: &str) -> String {
        let mut request = format!("{method} {path} HTTP/1.1\r\nConnection: close\r\n");
        if !headers.iter().any(|(name, _)| *name == "Host") {
            request.push_str(&format!("Host: 127.0.0.1:{}\r\n", self.port));
        }
        for (name, value) in headers {
            request.push_str(&format!("{name}: {value}\r\n"));
        }
        request.push_str(&format!("Content-Length: {}\r\n\r\n{body}", body.len()));
        request
    }

    /// Registers and opens the authorization page: the client's id, the
    /// request's query, and the page.
    fn authorizing(&self) -> (String, String, Got) {
        let client = self.ask(
            "POST",
            "/register",
            &[("Content-Type", "application/json")],
            &json!({"client_name": "Claude", "redirect_uris": [BACK]}).to_string(),
        );
        assert_eq!(client.status, 201);
        let client_id = client.json()["client_id"].as_str().unwrap().to_string();
        let challenge = base64url(&Sha256::digest(VERIFIER.as_bytes()));
        let query = format!(
            "response_type=code&client_id={client_id}&redirect_uri={}&code_challenge={challenge}&code_challenge_method=S256&state=xyz",
            escaped(BACK)
        );
        let page = self.ask("GET", &format!("/authorize?{query}"), &[], "");
        (client_id, query, page)
    }

    /// Where the waiting page `page` loads next.
    fn again(page: &Got) -> String {
        let (_, after) = page.body.split_once(";url=").unwrap();
        let (to, _) = after.split_once('"').unwrap();
        to.replace("&amp;", "&")
    }

    /// Registers, is allowed on the desk, and exchanges the code: an access
    /// token.
    fn signed_in(&self) -> String {
        let (client_id, query, page) = self.authorizing();
        assert_eq!(page.status, 200, "{}", page.body);
        assert!(
            page.body.contains("Connect Claude to your desktop"),
            "{}",
            page.body
        );
        let again = Desk::again(&page);
        assert!(
            again.starts_with(&format!("/authorize?{query}&ask=")),
            "{again}"
        );
        let waiting = self.ask("GET", &again, &[], "");
        assert_eq!(Desk::again(&waiting), again, "it waits on the same ask");
        let (client_name, site, matching, answer) =
            self.asked.lock().unwrap().last().unwrap().clone();
        assert_eq!(
            (client_name.as_str(), site.as_str()),
            ("Claude", "127.0.0.1:9")
        );
        assert!(
            page.body
                .contains(&format!("<p class=\"matching\">{matching}</p>")),
            "the page shows the dialog's number: {}",
            page.body
        );
        answer.give(Said::Allowed);
        let sent = self.ask("GET", &again, &[], "");
        assert_eq!(sent.status, 302, "{}", sent.body);
        let location = &sent.headers["location"];
        assert!(location.starts_with(BACK), "{location}");
        assert!(location.ends_with("&state=xyz"));
        let code = location
            .split(['?', '&'])
            .find_map(|field| field.strip_prefix("code="))
            .unwrap();
        let tokens = self.ask(
            "POST",
            "/token",
            &[("Content-Type", "application/x-www-form-urlencoded")],
            &format!(
                "grant_type=authorization_code&client_id={client_id}&code={code}&redirect_uri={}&code_verifier={VERIFIER}",
                escaped(BACK)
            ),
        );
        assert_eq!(tokens.status, 200, "{}", tokens.body);
        tokens.json()["access_token"].as_str().unwrap().to_string()
    }

    fn mcp(&self, token: &str, session: Option<&str>, message: &Value) -> Got {
        let bearer = format!("Bearer {token}");
        let mut headers = vec![
            ("Authorization", bearer.as_str()),
            ("Content-Type", "application/json"),
            ("Accept", "application/json, text/event-stream"),
        ];
        if let Some(session) = session {
            headers.push(("Mcp-Session-Id", session));
        }
        self.ask("POST", "/mcp", &headers, &message.to_string())
    }
}

fn base64url(bytes: &[u8]) -> String {
    URL_SAFE_NO_PAD.encode(bytes)
}

fn escaped(text: &str) -> String {
    text.replace(':', "%3A").replace('/', "%2F")
}

fn initialize() -> Value {
    json!({
        "jsonrpc": "2.0", "id": 0, "method": "initialize",
        "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "claude-ai"}}
    })
}

#[test]
fn mcp_asks_a_client_to_sign_in_and_says_where() {
    let desk = desk();
    let refused = desk.ask("POST", "/mcp", &[], &initialize().to_string());
    assert_eq!(refused.status, 401);
    let metadata_at = format!(
        "Bearer resource_metadata=\"http://127.0.0.1:{}/.well-known/oauth-protected-resource\"",
        desk.port
    );
    assert_eq!(refused.headers["www-authenticate"], metadata_at);
    let resource = desk.ask("GET", "/.well-known/oauth-protected-resource", &[], "");
    assert_eq!(
        resource.json()["authorization_servers"],
        json!([format!("http://127.0.0.1:{}", desk.port)])
    );
    let server = desk.ask("GET", "/.well-known/oauth-authorization-server", &[], "");
    assert_eq!(
        server.json()["code_challenge_methods_supported"],
        json!(["S256"])
    );
    assert_eq!(desk.mcp("made-up", None, &initialize()).status, 401);
}

#[test]
fn a_tool_call_says_its_time_on_the_desk_at_debug() {
    let desk = desk();
    let token = desk.signed_in();
    let started = desk.mcp(&token, None, &initialize());
    let session = started.headers["mcp-session-id"].clone();
    desk.mcp(
        &token,
        Some(&session),
        &json!({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "list_windows"}}),
    );
    let debugged = desk.debugged.lock().unwrap();
    assert!(
        debugged
            .iter()
            .any(|said| said.starts_with("\"list_windows\" took ")),
        "{debugged:?}"
    );
}

#[test]
fn a_signed_in_client_talks_in_a_session_until_it_ends_it() {
    let desk = desk();
    let token = desk.signed_in();
    let started = desk.mcp(&token, None, &initialize());
    assert_eq!(started.status, 200, "{}", started.body);
    assert_eq!(started.json()["result"]["serverInfo"]["name"], "domicile");
    let session = started.headers["mcp-session-id"].clone();

    let notified = desk.mcp(
        &token,
        Some(&session),
        &json!({"jsonrpc": "2.0", "method": "notifications/initialized"}),
    );
    assert_eq!(notified.status, 202);
    let listed = desk.mcp(
        &token,
        Some(&session),
        &json!({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "list_windows"}}),
    );
    assert_eq!(listed.json()["result"]["isError"], false, "{}", listed.body);
    assert_eq!(
        desk.mcp(
            &token,
            None,
            &json!({"jsonrpc": "2.0", "id": 2, "method": "ping"})
        )
        .status,
        400
    );

    let bearer = format!("Bearer {token}");
    let ended = desk.ask(
        "DELETE",
        "/mcp",
        &[("Authorization", &bearer), ("Mcp-Session-Id", &session)],
        "",
    );
    assert_eq!(ended.status, 204);
    let after = desk.mcp(
        &token,
        Some(&session),
        &json!({"jsonrpc": "2.0", "id": 3, "method": "ping"}),
    );
    assert_eq!(after.status, 404);
    wait_until(|| desk.gone.load(Ordering::SeqCst) >= 1);
}

/// A client names its own redirect, and the server sends it back as a header.
#[test]
fn a_redirect_that_is_no_header_is_refused_and_the_server_goes_on() {
    let desk = desk();
    for back in ["https://site.example/é", "https://a.example/\r\nX-Other: 1"] {
        let registered = desk.ask(
            "POST",
            "/register",
            &[],
            &json!({"redirect_uris": [back]}).to_string(),
        );
        assert_eq!(registered.status, 400, "{back}: {}", registered.body);
    }
    desk.signed_in();
}

#[test]
fn an_agent_goes_by_what_it_signed_in_as_whatever_it_calls_itself() {
    let desk = desk();
    let token = desk.signed_in();
    let listing = json!({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "list_windows"}});
    for params in [
        json!({"clientInfo": {"name": "Other", "title": "Someone else"}}),
        json!("no object"),
    ] {
        let starting = json!({"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": params});
        let session = desk.mcp(&token, None, &starting).headers["mcp-session-id"].clone();
        desk.mcp(&token, Some(&session), &listing);
        desk.mcp(&token, Some(&session), &called_in("chat-1", "list_windows"));
    }
    let other = desk.signed_in();
    let session = desk.mcp(&other, None, &initialize()).headers["mcp-session-id"].clone();
    desk.mcp(&other, Some(&session), &listing);
    let names = desk.names.lock().unwrap();
    assert_eq!(names.len(), 4, "each session's own, and the chat two share");
    assert!(names.iter().all(|(name, _)| name == "Claude (127.0.0.1)"));
    let mine = &names[0].1;
    assert!(names[..3].iter().all(|(_, sign_in)| sign_in == mine));
    assert_ne!(&names[3].1, mine, "another sign-in of the same name");
}

#[test]
fn an_idle_session_ends_and_lets_its_agent_go() {
    let desk = desk();
    let token = desk.signed_in();
    let session = desk.mcp(&token, None, &initialize()).headers["mcp-session-id"].clone();
    desk.mcp(
        &token,
        Some(&session),
        &json!({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "list_windows"}}),
    );
    desk.now.fetch_add(IDLE_MS, Ordering::SeqCst);
    // Between requests, too.
    wait_until(|| desk.gone.load(Ordering::SeqCst) >= 1);
    // Access tokens last an hour, longer than a session idles.
    let after = desk.mcp(
        &token,
        Some(&session),
        &json!({"jsonrpc": "2.0", "id": 2, "method": "ping"}),
    );
    assert_eq!(after.status, 404);
}

#[test]
fn a_sessions_agent_that_calls_nothing_for_a_while_lets_go_and_its_next_call_asks_again() {
    let desk = desk_letting_go_after(Duration::from_millis(50));
    let token = desk.signed_in();
    let session = desk.mcp(&token, None, &initialize()).headers["mcp-session-id"].clone();
    let listing = json!({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "list_windows"}});
    desk.mcp(&token, Some(&session), &listing);
    wait_until(|| desk.gone.load(Ordering::SeqCst) >= 1);
    assert_eq!(desk.mcp(&token, Some(&session), &listing).status, 200);
    assert_eq!(desk.admitted.load(Ordering::SeqCst), 2);
}

/// A tool call in the conversation ChatGPT names `chat`.
fn called_in(chat: &str, tool: &str) -> Value {
    json!({
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": {"name": tool, "_meta": {"openai/session": chat}}
    })
}

impl Desk {
    /// Starts an MCP session and makes one call in it, as ChatGPT does for
    /// each tool call.
    fn called_once(&self, token: &str, call: &Value) -> Got {
        let session = self.mcp(token, None, &initialize()).headers["mcp-session-id"].clone();
        self.mcp(token, Some(&session), call)
    }
}

#[test]
fn sessions_in_one_conversation_share_one_grant() {
    let desk = desk();
    let token = desk.signed_in();
    for tool in ["list_windows", "status", "list_windows"] {
        let called = desk.called_once(&token, &called_in("chat-1", tool));
        assert_eq!(called.json()["result"]["isError"], false, "{}", called.body);
    }
    assert_eq!(desk.admitted.load(Ordering::SeqCst), 1);

    desk.called_once(&token, &called_in("chat-2", "list_windows"));
    assert_eq!(desk.admitted.load(Ordering::SeqCst), 2, "another chat asks");
    let other = desk.signed_in();
    desk.called_once(&other, &called_in("chat-1", "list_windows"));
    assert_eq!(
        desk.admitted.load(Ordering::SeqCst),
        3,
        "another client's chat asks, though its id is the same"
    );

    let stopped = desk.called_once(&token, &called_in("chat-1", "stop_using_desktop"));
    assert_eq!(
        stopped.json()["result"]["isError"],
        false,
        "{}",
        stopped.body
    );
    wait_until(|| desk.gone.load(Ordering::SeqCst) >= 1);
    desk.called_once(&token, &called_in("chat-1", "list_windows"));
    assert_eq!(
        desk.admitted.load(Ordering::SeqCst),
        4,
        "it asks again once"
    );
    desk.called_once(&token, &called_in("chat-1", "list_windows"));
    assert_eq!(desk.admitted.load(Ordering::SeqCst), 4);
}

#[test]
fn sessions_with_no_conversation_each_ask() {
    let desk = desk();
    let token = desk.signed_in();
    let call = json!({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "list_windows"}});
    desk.called_once(&token, &call);
    desk.called_once(&token, &call);
    assert_eq!(desk.admitted.load(Ordering::SeqCst), 2);
}

#[test]
fn an_idle_conversation_lets_its_agent_go() {
    let desk = desk();
    let token = desk.signed_in();
    desk.called_once(&token, &called_in("chat-1", "list_windows"));
    desk.now.fetch_add(IDLE_MS, Ordering::SeqCst);
    wait_until(|| desk.gone.load(Ordering::SeqCst) >= 1);
    desk.called_once(&token, &called_in("chat-1", "list_windows"));
    assert_eq!(desk.admitted.load(Ordering::SeqCst), 2);
}

#[test]
fn a_session_is_only_for_the_client_that_started_it() {
    let desk = desk();
    let token = desk.signed_in();
    let session = desk.mcp(&token, None, &initialize()).headers["mcp-session-id"].clone();
    let other = desk.signed_in();
    let listing = json!({"jsonrpc": "2.0", "id": 1, "method": "tools/list"});

    assert_eq!(desk.mcp(&other, Some(&session), &listing).status, 404);
    let bearer = format!("Bearer {other}");
    let ended = desk.ask(
        "DELETE",
        "/mcp",
        &[("Authorization", &bearer), ("Mcp-Session-Id", &session)],
        "",
    );
    assert_eq!(ended.status, 404);
    assert_eq!(desk.mcp(&token, Some(&session), &listing).status, 200);
}

#[test]
fn a_request_too_large_is_told_so() {
    let desk = desk();
    let token = desk.signed_in();
    let message = |bytes: usize| {
        let mut message = initialize().to_string();
        message.push_str(&" ".repeat(bytes - message.len()));
        message
    };
    let bearer = format!("Bearer {token}");
    let headers = [("Authorization", bearer.as_str())];
    let most = desk.ask("POST", "/mcp", &headers, &message(1 << 20));
    assert_eq!(most.status, 200);
    for path in ["/mcp", "/register", "/token"] {
        let refused = desk.ask("POST", path, &headers, &message((1 << 20) + 1));
        assert_eq!(refused.status, 413, "{path}");
    }
}

#[test]
fn a_request_for_another_host_or_origin_is_refused() {
    let desk = desk();
    let rebound = desk.ask(
        "GET",
        "/.well-known/oauth-authorization-server",
        &[("Host", "evil.example")],
        "",
    );
    assert_eq!(rebound.status, 403);
    let cross = desk.ask(
        "GET",
        "/.well-known/oauth-authorization-server",
        &[("Origin", "https://evil.example")],
        "",
    );
    assert_eq!(cross.status, 403);
    let local = desk.ask(
        "GET",
        "/.well-known/oauth-authorization-server",
        &[("Host", &format!("localhost:{}", desk.port))],
        "",
    );
    assert_eq!(local.status, 200);
}

#[test]
fn a_client_the_user_declines_is_told_so() {
    let desk = desk();
    let (_, _, page) = desk.authorizing();
    let again = Desk::again(&page);
    desk.asked.lock().unwrap()[0].3.give(Said::Declined);
    let declined = desk.ask("GET", &again, &[], "");
    assert_eq!(declined.status, 200);
    assert!(
        declined.body.contains("Claude wasn't connected"),
        "{}",
        declined.body
    );
    assert!(!declined.body.contains("refresh"));
}

fn wait_until(mut done: impl FnMut() -> bool) {
    for _ in 0..200 {
        if done() {
            return;
        }
        thread::sleep(Duration::from_millis(10));
    }
    panic!("it never happened");
}

#[test]
fn a_long_answer_is_not_held_back_for_an_acknowledgment() {
    let desk = desk();
    // Once it answers, it serves; a connection queued before may not be
    // served the same way.
    assert_eq!(desk.ask("GET", "/authorize", &[], "").status, 400);
    let stream = TcpStream::connect(("127.0.0.1", desk.port)).unwrap();
    stream.set_nodelay(true).unwrap();
    let mut reader = io::BufReader::new(stream.try_clone().unwrap());
    let mut writer = stream;
    let request = format!(
        "GET /authorize HTTP/1.1\r\nHost: 127.0.0.1:{}\r\n\r\n",
        desk.port
    );
    let quickest = quickest(|| {
        writer.write_all(request.as_bytes()).unwrap();
        let length = answered_length(&mut reader);
        assert!(length > 1024, "the page is {length} bytes");
    });
    assert!(
        quickest < Duration::from_millis(30),
        "the quickest answer took {quickest:?}"
    );
}

/// Reads one answer off `reader` and says how long its body is.
fn answered_length(reader: &mut impl io::BufRead) -> usize {
    let mut length = 0;
    loop {
        let mut line = String::new();
        reader.read_line(&mut line).unwrap();
        if line == "\r\n" {
            break;
        }
        if let Some(value) = line.to_ascii_lowercase().strip_prefix("content-length: ") {
            length = value.trim().parse().unwrap();
        }
    }
    let mut body = vec![0; length];
    reader.read_exact(&mut body).unwrap();
    length
}

/// The quickest of five runs of `exchange` on a connection already in use. A
/// piece held back for an acknowledgment holds every run for ~40 ms.
fn quickest(mut exchange: impl FnMut()) -> Duration {
    exchange();
    (0..5)
        .map(|_| {
            let started = std::time::Instant::now();
            exchange();
            started.elapsed()
        })
        .min()
        .unwrap()
}

/// What `sent` got back, however little, once the server is done with it.
fn sent_as_it_is(desk: &Desk, sent: &[u8]) -> Vec<u8> {
    let mut stream = TcpStream::connect(("127.0.0.1", desk.port)).unwrap();
    // The server may have hung up before it is all sent or read.
    let _ = stream.write_all(sent);
    let _ = stream.shutdown(std::net::Shutdown::Write);
    let mut answer = Vec::new();
    let _ = stream.read_to_end(&mut answer);
    answer
}

/// The status `sent` is answered with.
fn status_of(desk: &Desk, sent: &str) -> u16 {
    Got::read(&String::from_utf8(sent_as_it_is(desk, sent.as_bytes())).unwrap()).status
}

#[test]
fn a_request_too_long_or_of_no_clear_length_is_refused() {
    let desk = desk();
    let host = format!("Host: 127.0.0.1:{}\r\n", desk.port);
    let register = format!("POST /register HTTP/1.1\r\n{host}");
    for (rest, status) in [
        (
            "Content-Length: 18446744073709551615\r\n\r\n{}".to_string(),
            413,
        ),
        ("Content-Length: 18446744073709551616\r\n\r\n{}".into(), 413),
        ("Content-Length: 9000000000000000000\r\n\r\n{}".into(), 413),
        (
            "Content-Length: 2\r\nContent-Length: 3\r\n\r\n{}".into(),
            400,
        ),
        (
            "Content-Length: 2\r\nTransfer-Encoding: chunked\r\n\r\n{}".into(),
            400,
        ),
        ("Content-Length: -2\r\n\r\n{}".into(), 400),
        ("Content-Length: 5\r\n\r\n{}".into(), 400),
        (
            "Transfer-Encoding: chunked\r\n\r\nfffffffffffffff\r\n{}".into(),
            413,
        ),
        (format!("A: {}\r\n\r\n", "b".repeat(100_000)), 431),
        ("A: b\r\n".repeat(200) + "\r\n", 431),
    ] {
        let sent = format!("{register}{rest}");
        assert_eq!(status_of(&desk, &sent), status, "{sent:.200}");
    }
    desk.signed_in();
}

#[test]
fn a_body_in_chunks_is_read_whole() {
    let desk = desk();
    let sent = format!(
        "POST /register HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nTransfer-Encoding: chunked\r\n\r\n\
         14\r\n{{\"redirect_uris\": [\"\r\n1e;a=b\r\nhttp://127.0.0.1:9/callback\"]}}\r\n0\r\nA: b\r\n\r\n",
        desk.port
    );
    assert_eq!(status_of(&desk, &sent), 201);
}

#[test]
fn a_client_that_waits_to_be_told_to_send_its_body_is_told() {
    let desk = desk();
    let mut stream = TcpStream::connect(("127.0.0.1", desk.port)).unwrap();
    let head = format!(
        "POST /register HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\nExpect: 100-continue\r\nContent-Length: 2\r\n\r\n",
        desk.port
    );
    stream.write_all(head.as_bytes()).unwrap();
    let told = "HTTP/1.1 100 Continue\r\n\r\n";
    let mut heard = vec![0; told.len()];
    stream.read_exact(&mut heard).unwrap();
    assert_eq!(String::from_utf8(heard).unwrap(), told);
    stream.write_all(b"{}").unwrap();
    let mut answer = String::new();
    stream.read_to_string(&mut answer).unwrap();
    assert_eq!(Got::read(&answer).status, 400);
}

/// A proxy that reads one of these another way than the desk does would pass
/// on what its own client hid in it as a request of its own.
#[test]
fn a_request_a_proxy_could_read_another_way_is_refused_with_all_after_it() {
    let desk = desk();
    let host = format!("Host: 127.0.0.1:{}\r\n", desk.port);
    let next = format!("GET /x HTTP/1.1\r\n{host}\r\n");
    let chunks = "Transfer-Encoding: chunked\r\n";
    for rest in [
        "A: b\n\r\n".to_string(),
        "\n".into(),
        "Host: evil.example\r\n\r\n".into(),
        "Origin: http://localhost\r\nOrigin: http://evil.example\r\n\r\n".into(),
        "Authorization: Bearer a\r\nAuthorization: Bearer b\r\n\r\n".into(),
        "Mcp-Session-Id: a\r\nMcp-Session-Id: b\r\n\r\n".into(),
        format!("{chunks}Transfer-Encoding: identity\r\n\r\n0\r\n\r\n"),
        "Transfer-Encoding: \u{a0}chunked\r\n\r\n0\r\n\r\n".into(),
        "Content-Length: \u{a0}3\r\n\r\nabc".into(),
        format!("{chunks}\r\n1\na\n0\n\n"),
        format!("{chunks}\r\n2;\nxx\r\n0\r\n\r\n"),
        format!("{chunks}\r\n1 \u{b}\r\na\r\n0\r\n\r\n"),
        format!("{chunks}\r\n1\r\r\na\r\n0\r\n\r\n"),
        format!("{chunks}\r\n1\r\na\n0\r\n\r\n"),
        format!("{chunks}\r\n1\r\nab\r\n0\r\n\r\n"),
        format!("{chunks}\r\n0\r\nno colon\r\n\r\n"),
    ] {
        let sent = format!("POST /register HTTP/1.1\r\n{host}{rest}{next}");
        let answer = String::from_utf8(sent_as_it_is(&desk, sent.as_bytes())).unwrap();
        assert_eq!(answer.matches("HTTP/1.1 ").count(), 1, "{sent:?}: {answer}");
        assert_eq!(Got::read(&answer).status, 400, "{sent:?}");
    }
    let old = format!("POST /register HTTP/1.0\r\n{host}{chunks}\r\n0\r\n\r\n");
    assert_eq!(status_of(&desk, &old), 400);
    let closes = format!(
        "GET /x HTTP/1.1\r\n{host}Connection: keep-alive\r\nConnection: close\r\n\r\n{next}"
    );
    let answer = String::from_utf8(sent_as_it_is(&desk, closes.as_bytes())).unwrap();
    assert_eq!(answer.matches("HTTP/1.1 ").count(), 1, "{answer}");
}

/// Each is answered with none of its body sent, so none of it was held.
#[test]
fn a_client_that_may_not_ask_is_refused_before_its_body() {
    let desk = desk();
    let host = format!("127.0.0.1:{}", desk.port);
    for (host, path, length, status) in [
        ("evil.example", "/mcp", 1 << 20, 403),
        (host.as_str(), "/mcp", 1 << 20, 401),
        (host.as_str(), "/register", (64 << 10) + 1, 413),
    ] {
        let mut stream = TcpStream::connect(("127.0.0.1", desk.port)).unwrap();
        let head = format!("POST {path} HTTP/1.1\r\nHost: {host}\r\nContent-Length: {length}\r\nExpect: 100-continue\r\n\r\n");
        stream.write_all(head.as_bytes()).unwrap();
        let mut answer = String::new();
        stream.read_to_string(&mut answer).unwrap();
        assert_eq!(Got::read(&answer).status, status, "{path}");
    }
}

/// Limits too short to wait out.
const SHORT: Limits = Limits {
    patience: Duration::from_millis(200),
    rest: Duration::from_millis(200),
    connections: 8,
};

#[test]
fn a_client_that_sends_a_little_at_a_time_runs_out_of_time() {
    let desk = desk_limited(SHORT);
    let mut stream = TcpStream::connect(("127.0.0.1", desk.port)).unwrap();
    stream.write_all(b"GET /x HTTP/1.1\r\nA: ").unwrap();
    stream
        .set_read_timeout(Some(Duration::from_millis(20)))
        .unwrap();
    // Never quiet for as long as it has in all.
    let mut answer = [0; 12];
    wait_until(|| {
        stream.write_all(b"b").unwrap();
        stream.read_exact(&mut answer).is_ok()
    });
    assert_eq!(&answer, b"HTTP/1.1 408");
}

#[test]
fn a_client_that_says_nothing_is_hung_up_on() {
    let desk = desk_limited(SHORT);
    let mut answer = Vec::new();
    let mut silent = TcpStream::connect(("127.0.0.1", desk.port)).unwrap();
    silent.read_to_end(&mut answer).unwrap();
    assert_eq!(answer, b"", "before its first request");

    let mut resting = TcpStream::connect(("127.0.0.1", desk.port)).unwrap();
    let request = format!("GET /x HTTP/1.1\r\nHost: 127.0.0.1:{}\r\n\r\n", desk.port);
    resting.write_all(request.as_bytes()).unwrap();
    resting.read_to_end(&mut answer).unwrap();
    assert!(answer.starts_with(b"HTTP/1.1 404"), "after one");
}

#[test]
fn a_client_that_reads_no_answers_is_hung_up_on() {
    let desk = desk_limited(SHORT);
    let mut stream = TcpStream::connect(("127.0.0.1", desk.port)).unwrap();
    stream
        .set_write_timeout(Some(Duration::from_secs(20)))
        .unwrap();
    let requests = format!("GET /x HTTP/1.1\r\nHost: 127.0.0.1:{}\r\n\r\n", desk.port).repeat(200);
    let why = loop {
        if let Err(why) = stream.write_all(requests.as_bytes()) {
            break why;
        }
    };
    assert_ne!(why.kind(), io::ErrorKind::WouldBlock, "it still holds on");
}

#[test]
fn a_connection_past_the_most_ends_the_one_that_waited_longest() {
    let desk = desk_limited(Limits {
        connections: 2,
        ..Limits::default()
    });
    let request = format!("GET /x HTTP/1.1\r\nHost: 127.0.0.1:{}\r\n\r\n", desk.port);
    let answers = |stream: &mut TcpStream| {
        stream.write_all(request.as_bytes()).unwrap();
        answered_length(&mut io::BufReader::new(stream))
    };
    let connected = || TcpStream::connect(("127.0.0.1", desk.port)).unwrap();
    let (mut first, mut second) = (connected(), connected());
    answers(&mut first);
    answers(&mut second);
    let mut third = connected();
    assert_ne!(answers(&mut third), 0);
    assert_eq!(first.read(&mut [0]).unwrap(), 0, "it is hung up on");
    assert_ne!(answers(&mut second), 0);
    assert_ne!(answers(&mut third), 0);
}

/// Sends `count` broken requests, and checks that each is answered and none
/// failed inside, which answers 500, and that agents can still sign in.
fn broken_requests(seed: u64, count: usize) {
    let mut random = Random::seeded(seed);
    let desk = desk();
    let token = desk.signed_in();
    let started = desk.mcp(&token, None, &initialize());
    let session = started.headers["mcp-session-id"].clone();
    let (_, query, page) = desk.authorizing();
    let bearer = format!("Bearer {token}");
    let signed_in = [
        ("Authorization", bearer.as_str()),
        ("Content-Type", "application/json"),
        ("Accept", "application/json, text/event-stream"),
        ("Mcp-Session-Id", session.as_str()),
    ];
    let call = json!({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": {"name": "list_windows", "arguments": {}}});
    let register = json!({"client_name": "Claude", "redirect_uris": [BACK]});
    let whole = [
        desk.request("POST", "/register", &[], &register.to_string()),
        desk.request("GET", &format!("/authorize?{query}"), &[], ""),
        desk.request("GET", &Desk::again(&page), &[], ""),
        desk.request(
            "POST",
            "/token",
            &[],
            "grant_type=refresh_token&client_id=a&refresh_token=b",
        ),
        desk.request("POST", "/mcp", &signed_in, &initialize().to_string()),
        desk.request("POST", "/mcp", &signed_in, &call.to_string()),
        desk.request("DELETE", "/mcp", &signed_in[..2], ""),
        desk.request("GET", "/.well-known/oauth-authorization-server", &[], ""),
    ];
    for at in 0..count {
        let request = &whole[random.below(whole.len())];
        let sent = damaged(&mut random, request.as_bytes());
        let answer = sent_as_it_is(&desk, &sent);
        let nothing = sent.iter().all(|byte| b"\r\n".contains(byte));
        assert!(
            nothing || (answer.starts_with(b"HTTP/1.1 ") && !answer.starts_with(b"HTTP/1.1 500")),
            "seed {seed}, request {at}: {}",
            String::from_utf8_lossy(&sent)
        );
    }
    // The desk asks about one sign-in at a time.
    for (_, _, _, answer) in desk.asked.lock().unwrap().iter() {
        answer.give(Said::Declined);
    }
    desk.signed_in();
}

#[test]
fn broken_requests_are_answered_or_refused() {
    broken_requests(number("SEED", 1), 300);
}

/// Hours of it, by hand: `RUNS=1000 cargo test … -- --ignored`.
#[test]
#[ignore = "long; run by hand"]
fn broken_requests_are_answered_or_refused_for_hours() {
    each_seed(|seed| broken_requests(seed, 5000));
}
