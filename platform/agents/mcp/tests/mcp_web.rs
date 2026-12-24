//! Tests for the desk's side of the relay: an agent's TLS connection to the
//! desk's address reaches the HTTP server on the desk, through the relay.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicU64, AtomicU8, Ordering};
use std::sync::{mpsc, Arc};
use std::thread;
use std::time::{Duration, Instant};

use domicile_mcp::web::{
    bridged, dial, reach, retry_now, serve, server_config, Certificates, DeskPort, Reach, WebStatus,
};
use domicile_relay::{Relay, RelaySays};
use rustls::pki_types::ServerName;
use rustls::{ClientConfig, ClientConnection, RootCertStore, StreamOwned};

/// A relay for `relay.example`: (public port, desk port).
fn relay() -> (u16, DeskPort) {
    let public = TcpListener::bind("127.0.0.1:0").unwrap();
    let desks = TcpListener::bind("127.0.0.1:0").unwrap();
    let ports = (public.local_addr().unwrap().port(), plainly(&desks));
    let counter = AtomicU8::new(0);
    let relay = Relay::new("relay.example", move || {
        [counter.fetch_add(1, Ordering::SeqCst); 32]
    });
    thread::spawn(move || relay.serve(public, desks));
    ports
}

/// How a desk dials the relay listening on `desks` in plain TCP.
fn plainly(desks: &TcpListener) -> DeskPort {
    DeskPort::at(&format!("tcp://{}", desks.local_addr().unwrap())).unwrap()
}

/// An HTTP server that answers every request "hello".
fn local() -> SocketAddr {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    thread::spawn(move || {
        for stream in listener.incoming() {
            let mut stream = stream.unwrap();
            let mut read = Vec::new();
            let mut byte = [0];
            while !read.ends_with(b"\r\n\r\n") && stream.read(&mut byte).unwrap() == 1 {
                read.push(byte[0]);
            }
            assert!(read.starts_with(b"GET /mcp HTTP/1.1\r\n"));
            stream
                .write_all(
                    b"HTTP/1.1 200 OK\r\nContent-Length: 5\r\nConnection: close\r\n\r\nhello",
                )
                .unwrap();
        }
    });
    address
}

/// A certificate authority.
struct Authority {
    certificate: rcgen::Certificate,
    params: rcgen::CertificateParams,
    key: rcgen::KeyPair,
}

impl Authority {
    fn new() -> Authority {
        let key = rcgen::KeyPair::generate().unwrap();
        let mut params = rcgen::CertificateParams::new(Vec::<String>::new()).unwrap();
        params.is_ca = rcgen::IsCa::Ca(rcgen::BasicConstraints::Unconstrained);
        Authority {
            certificate: params.self_signed(&key).unwrap(),
            params,
            key,
        }
    }

    /// A certificate for `host` and its key, as PEM.
    fn certified(&self, host: &str) -> (String, String) {
        let key = rcgen::KeyPair::generate().unwrap();
        let certificate = rcgen::CertificateParams::new(vec![host.to_string()])
            .unwrap()
            .signed_by(&key, &rcgen::Issuer::from_params(&self.params, &self.key))
            .unwrap();
        (certificate.pem(), key.serialize_pem())
    }

    /// Trust in this authority alone.
    fn roots(&self) -> RootCertStore {
        let mut roots = RootCertStore::empty();
        roots.add(self.certificate.der().clone()).unwrap();
        roots
    }
}

/// Listens for desks over TLS in front of the relay at `desks`, as the host
/// that runs Domicile's does, with a certificate for `host`. Returns its
/// address.
fn in_front_of(desks: SocketAddr, authority: &Authority, host: &str) -> SocketAddr {
    let (chain, key) = authority.certified(host);
    let certificates = Arc::new(Certificates::default());
    certificates.set(&chain, &key).unwrap();
    let config = server_config(certificates);
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    thread::spawn(move || {
        for tls in listener.incoming() {
            let config = Arc::clone(&config);
            thread::spawn(move || {
                let _ = bridged(tls.unwrap(), &config, desks);
            });
        }
    });
    address
}

/// An agent's TLS connection to a desk dialed in to a relay in plain TCP;
/// see [`connected_at`].
fn connected(local: SocketAddr) -> (StreamOwned<ClientConnection, TcpStream>, String) {
    let (public, desks) = relay();
    connected_at(public, desks, local)
}

/// An agent's TLS connection to a desk dialed in to the relay at `desks`,
/// whose plaintext goes to the HTTP server at `local`, and the desk's host.
fn connected_at(
    public: u16,
    desks: DeskPort,
    local: SocketAddr,
) -> (StreamOwned<ClientConnection, TcpStream>, String) {
    let dialed = dial(&desks, &[9; 32]).unwrap();
    let host = dialed.host.clone();
    assert!(host.ends_with(".relay.example"), "{host}");

    let authority = Authority::new();
    let (chain, key) = authority.certified(&host);
    let certificates = Arc::new(Certificates::default());
    assert!(!certificates.ready());
    certificates.set(&chain, &key).unwrap();
    assert!(certificates.ready());

    let config = server_config(Arc::clone(&certificates));
    thread::spawn(move || serve(dialed, &desks, &config, local));

    let mut client_config = ClientConfig::builder_with_provider(Arc::new(
        rustls::crypto::aws_lc_rs::default_provider(),
    ))
    .with_safe_default_protocol_versions()
    .unwrap()
    .with_root_certificates(authority.roots())
    .with_no_client_auth();
    client_config.alpn_protocols = vec![b"h2".to_vec(), b"http/1.1".to_vec()];
    let connection = ClientConnection::new(
        Arc::new(client_config),
        ServerName::try_from(host.clone()).unwrap(),
    )
    .unwrap();
    let tcp = TcpStream::connect(("127.0.0.1", public)).unwrap();
    tcp.set_read_timeout(Some(std::time::Duration::from_secs(10)))
        .unwrap();
    (StreamOwned::new(connection, tcp), host)
}

#[test]
fn an_agent_reaches_the_desk_through_the_relay_and_only_the_desk_decrypts() {
    let (mut tls, host) = connected(local());
    tls.write_all(format!("GET /mcp HTTP/1.1\r\nHost: {host}\r\n\r\n").as_bytes())
        .unwrap();
    let mut answer = String::new();
    let _ = tls.read_to_string(&mut answer);
    assert!(answer.ends_with("\r\n\r\nhello"), "{answer}");
}

/// A relay reached over TLS as `localhost`, by a certificate from
/// `authority` for `host`: (public port, its address for desks).
fn relay_over_tls(authority: &Authority, host: &str) -> (u16, String) {
    let public = TcpListener::bind("127.0.0.1:0").unwrap();
    let desks = TcpListener::bind("127.0.0.1:0").unwrap();
    let ports = (
        public.local_addr().unwrap().port(),
        format!(
            "localhost:{}",
            in_front_of(desks.local_addr().unwrap(), authority, host).port()
        ),
    );
    let counter = AtomicU8::new(0);
    let relay = Relay::new("relay.example", move || {
        [counter.fetch_add(1, Ordering::SeqCst); 32]
    });
    thread::spawn(move || relay.serve(public, desks));
    ports
}

#[test]
fn an_agent_reaches_a_desk_that_dials_the_relay_over_tls() {
    let authority = Authority::new();
    let (public, desks) = relay_over_tls(&authority, "localhost");
    let desks = DeskPort::trusting(&desks, authority.roots()).unwrap();
    let (mut tls, host) = connected_at(public, desks, local());
    tls.write_all(format!("GET /mcp HTTP/1.1\r\nHost: {host}\r\n\r\n").as_bytes())
        .unwrap();
    let mut answer = String::new();
    let _ = tls.read_to_string(&mut answer);
    assert!(answer.ends_with("\r\n\r\nhello"), "{answer}");
}

#[test]
fn a_desk_dials_no_relay_whose_certificate_it_cannot_check() {
    let authority = Authority::new();
    let (_, unknown) = relay_over_tls(&authority, "localhost");
    let (_, misnamed) = relay_over_tls(&authority, "elsewhere.example");
    for (relay, refused) in [
        (DeskPort::at(&unknown), "UnknownIssuer"),
        (
            DeskPort::trusting(&misnamed, authority.roots()),
            "not valid for name",
        ),
    ] {
        let why = dial(&relay.unwrap(), &[9; 32]).err().unwrap().to_string();
        assert!(why.contains(refused), "{why}");
    }
}

#[test]
fn a_desk_speaks_tls_first_to_a_relay_not_said_to_be_plain() {
    let relay = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = DeskPort::at(&relay.local_addr().unwrap().to_string()).unwrap();
    let desk = thread::spawn(move || dial(&port, &[9; 32]).is_err());
    let mut first = [0];
    relay.accept().unwrap().0.read_exact(&mut first).unwrap();
    // A TLS handshake record.
    assert_eq!(first, [22]);
    assert!(desk.join().unwrap());
}

/// What an agent sends and is sent keeps its order and its end, TLS inside
/// TLS.
#[test]
fn a_long_exchange_comes_through_a_relay_over_tls_whole() {
    let echo = TcpListener::bind("127.0.0.1:0").unwrap();
    let local = echo.local_addr().unwrap();
    thread::spawn(move || {
        let (mut stream, _) = echo.accept().unwrap();
        let mut sent = Vec::new();
        stream.read_to_end(&mut sent).unwrap();
        stream.write_all(&sent).unwrap();
    });
    let authority = Authority::new();
    let (public, desks) = relay_over_tls(&authority, "localhost");
    let desks = DeskPort::trusting(&desks, authority.roots()).unwrap();
    let (mut tls, _) = connected_at(public, desks, local);
    let sent: Vec<u8> = (0..1_000_000u32).map(|at| (at % 251) as u8).collect();
    tls.write_all(&sent).unwrap();
    tls.conn.send_close_notify();
    tls.flush().unwrap();
    let mut answer = Vec::new();
    tls.read_to_end(&mut answer).unwrap();
    assert!(answer == sent, "{} bytes came back", answer.len());
}

#[test]
fn a_desk_hears_when_a_relay_over_tls_hangs_up() {
    let authority = Authority::new();
    let relay = TcpListener::bind("127.0.0.1:0").unwrap();
    let front = in_front_of(relay.local_addr().unwrap(), &authority, "localhost");
    let desks =
        DeskPort::trusting(&format!("localhost:{}", front.port()), authority.roots()).unwrap();
    let (said, heard) = mpsc::channel();
    let desk = thread::spawn(move || {
        let dialed = dial(&desks, &[9; 32]).unwrap();
        let config = server_config(Arc::new(Certificates::default()));
        let _ = serve(dialed, &desks, &config, local());
        said.send(()).unwrap();
    });
    drop(answered(&relay));
    heard.recv_timeout(PATIENCE).unwrap();
    desk.join().unwrap();
}

#[test]
fn a_relay_address_without_a_port_or_a_host_is_refused() {
    assert!(DeskPort::at("relay.example").is_err());
    assert!(DeskPort::at("tcp://relay.example").is_err());
    assert!(DeskPort::at("not a host:7445").is_err());
}

#[test]
fn a_connection_ends_when_the_agent_closes_it_whatever_follows() {
    // A server that takes what it is sent, then hangs up.
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let local = listener.local_addr().unwrap();
    thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        stream.read_to_end(&mut Vec::new()).unwrap();
    });
    let (mut tls, _) = connected(local);
    tls.write_all(b"asked").unwrap();
    tls.conn.send_close_notify();
    let mut last = Vec::new();
    while tls.conn.wants_write() {
        tls.conn.write_tls(&mut last).unwrap();
    }
    last.extend([0; 12 * 1024]);
    tls.sock.write_all(&last).unwrap();
    assert_eq!(tls.read(&mut [0; 16]).unwrap(), 0);
}

#[test]
fn an_exchange_in_pieces_is_not_held_back_for_an_acknowledgment() {
    // A server that answers each four bytes asked in two pieces, sending
    // each at once, as `domicile mcp --http` does.
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let local = listener.local_addr().unwrap();
    thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        stream.set_nodelay(true).unwrap();
        let mut asked = [0; 4];
        while stream.read_exact(&mut asked).is_ok() {
            stream.write_all(b"head").unwrap();
            thread::sleep(Duration::from_millis(5));
            stream.write_all(b"body").unwrap();
        }
    });
    let (mut tls, _) = connected(local);
    tls.sock.set_nodelay(true).unwrap();

    // Each piece is a TLS record of its own, apart enough for the desk to
    // pass each on alone.
    let quickest = quickest(|| {
        tls.write_all(b"as").unwrap();
        thread::sleep(Duration::from_millis(5));
        tls.write_all(b"ks").unwrap();
        let mut answer = [0; 8];
        tls.read_exact(&mut answer).unwrap();
        assert_eq!(&answer, b"headbody");
    });
    assert!(
        quickest < Duration::from_millis(30),
        "the quickest exchange took {quickest:?}"
    );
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

/// How long a test waits for something before failing.
const PATIENCE: Duration = Duration::from_secs(10);

/// The desk's address at [`answered`]'s relay.
const HOST: &str = "desk.relay.example";

/// Answers the desk that dials `relay` next, whatever its key. The relay hangs
/// up when what this returns drops.
fn answered(relay: &TcpListener) -> TcpStream {
    let (mut stream, _) = relay.accept().unwrap();
    let mut desk = BufReader::new(stream.try_clone().unwrap());
    for says in [
        RelaySays::Challenge {
            challenge: "00".into(),
        },
        RelaySays::Welcome { host: HOST.into() },
    ] {
        desk.read_line(&mut String::new()).unwrap();
        writeln!(stream, "{}", serde_json::to_string(&says).unwrap()).unwrap();
    }
    stream
}

/// Waits for the desk's status at `path` to be one `wanted` accepts.
fn status_when(path: &std::path::Path, wanted: impl Fn(&WebStatus) -> bool) -> WebStatus {
    let deadline = Instant::now() + PATIENCE;
    loop {
        let status = WebStatus::load(path);
        match status {
            Some(status) if wanted(&status) => return status,
            _ => assert!(Instant::now() < deadline, "the status is {status:?}"),
        }
        thread::sleep(Duration::from_millis(10));
    }
}

/// How to reach a desk that keeps its things in `home`, through `relay`. Its
/// certificates come from an authority that hangs up on each request, which
/// is counted.
fn reaching(home: &std::path::Path, relay: &TcpListener) -> (Reach, Arc<AtomicU8>) {
    // A desk dials for as long as this process runs. Were its port freed when
    // the test ends, it would dial whichever test's listener took it next.
    std::mem::forget(relay.try_clone().unwrap());
    let authority = TcpListener::bind("127.0.0.1:0").unwrap();
    let directory = format!("http://{}/directory", authority.local_addr().unwrap());
    let asked = Arc::new(AtomicU8::new(0));
    let counted = Arc::clone(&asked);
    thread::spawn(move || {
        for stream in authority.incoming() {
            drop(stream.unwrap());
            counted.fetch_add(1, Ordering::SeqCst);
        }
    });
    let reach = Reach {
        relay: plainly(relay),
        state: Some(home.join("state/relay.json")),
        directory,
        local: local(),
        clock: Arc::new(|| 2000),
        status: Some(home.join("run/web-agents.json")),
    };
    (reach, asked)
}

#[test]
fn a_desk_with_a_kept_certificate_is_ready_at_once_and_dials_again_when_the_relay_hangs_up() {
    let home = tempfile::tempdir().unwrap();
    let relay = TcpListener::bind("127.0.0.1:0").unwrap();
    let (reaches, asked) = reaching(home.path(), &relay);
    let state = reaches.state.clone().unwrap();
    let status = reaches.status.clone().unwrap();
    let made = rcgen::generate_simple_self_signed(vec![HOST.into()]).unwrap();
    let kept = serde_json::json!({
        "seed": "09".repeat(32),
        "certificate": {
            "host": HOST,
            "chain_pem": made.cert.pem(),
            "key_pem": made.signing_key.serialize_pem(),
            "issued_ms": 1000,
        },
    });
    std::fs::create_dir_all(state.parent().unwrap()).unwrap();
    std::fs::write(&state, kept.to_string()).unwrap();

    let desk = thread::spawn(move || reach(reaches).unwrap());
    let control = answered(&relay);
    assert_eq!(desk.join().unwrap(), HOST);
    let reached = WebStatus {
        address: Some(format!("https://{HOST}/mcp")),
        ready: true,
        problem: None,
    };
    assert_eq!(WebStatus::load(&status), Some(reached.clone()));

    drop(control);
    let lost = status_when(&status, |status| status.problem.is_some());
    assert_eq!(
        lost,
        WebStatus {
            problem: Some("Lost the relay; reconnecting".into()),
            ..reached.clone()
        }
    );
    let _control = answered(&relay);
    assert_eq!(
        status_when(&status, |status| status.problem.is_none()),
        reached
    );
    assert_eq!(
        asked.load(Ordering::SeqCst),
        0,
        "a certificate that is not due is not renewed"
    );
}

#[test]
fn a_desk_whose_key_cannot_be_read_says_so_and_does_not_replace_it() {
    let home = tempfile::tempdir().unwrap();
    let relay = TcpListener::bind("127.0.0.1:0").unwrap();
    let (reaches, _asked) = reaching(home.path(), &relay);
    let state = reaches.state.clone().unwrap();
    let status = reaches.status.clone().unwrap();
    // Reading a directory fails, as reading a file on a bad disk does.
    std::fs::create_dir_all(&state).unwrap();

    assert!(reach(reaches).is_err());

    let problem = WebStatus::load(&status).unwrap().problem.unwrap();
    assert!(
        problem.starts_with("Can't read the desk's key: "),
        "{problem}"
    );
    assert!(state.is_dir());
}

#[test]
fn a_desk_whose_key_cannot_be_saved_is_reached_all_the_same() {
    let home = tempfile::tempdir().unwrap();
    let relay = TcpListener::bind("127.0.0.1:0").unwrap();
    let (mut reaches, _asked) = reaching(home.path(), &relay);
    // Nothing can be made in `/proc`, as on a full disk.
    reaches.state = Some("/proc/domicile/relay.json".into());

    let desk = thread::spawn(move || reach(reaches).unwrap());
    let _control = answered(&relay);

    assert_eq!(desk.join().unwrap(), HOST);
}

#[test]
fn a_desk_that_gets_no_certificate_says_so_keeps_its_key_and_tries_again_when_asked() {
    let home = tempfile::tempdir().unwrap();
    let relay = TcpListener::bind("127.0.0.1:0").unwrap();
    let (reaches, asked) = reaching(home.path(), &relay);
    let state = reaches.state.clone().unwrap();
    let status = reaches.status.clone().unwrap();

    let desk = thread::spawn(move || reach(reaches).unwrap());
    let _control = answered(&relay);
    desk.join().unwrap();

    let failed = status_when(&status, |status| status.problem.is_some());
    assert!(!failed.ready);
    let problem = failed.problem.unwrap();
    assert!(
        problem.starts_with("Couldn't get a certificate, trying again in 2 minutes: "),
        "{problem}"
    );
    // Its address is named for its key, so a restart must find the same one.
    let kept: serde_json::Value = serde_json::from_slice(&std::fs::read(&state).unwrap()).unwrap();
    assert_eq!(kept["seed"].as_str().unwrap().len(), 64);
    assert!(kept["account"].is_string());

    let before = asked.load(Ordering::SeqCst);
    retry_now(&status).unwrap();
    let deadline = Instant::now() + PATIENCE;
    while asked.load(Ordering::SeqCst) == before {
        assert!(Instant::now() < deadline, "it never asked again");
        thread::sleep(Duration::from_millis(10));
    }
}

/// Days since the epoch as milliseconds.
const fn days(days: u64) -> u64 {
    days * 24 * 60 * 60 * 1000
}

/// Keeps a certificate for [`HOST`] at `state`, good from the epoch for
/// `lasting` days.
fn keep_certificate(state: &std::path::Path, lasting: i64) {
    let key = rcgen::KeyPair::generate().unwrap();
    let mut params = rcgen::CertificateParams::new(vec![HOST.into()]).unwrap();
    params.not_before = rcgen::date_time_ymd(1970, 1, 1);
    params.not_after = params.not_before + Duration::from_secs(lasting as u64 * 24 * 60 * 60);
    let chain = params.self_signed(&key).unwrap().pem();
    keep(state, &chain, &key.serialize_pem());
}

/// Keeps `chain` and its `key` at `state`, issued at the epoch for [`HOST`].
fn keep(state: &std::path::Path, chain: &str, key: &str) {
    let kept = serde_json::json!({
        "seed": "09".repeat(32),
        "certificate": {
            "host": HOST,
            "chain_pem": chain,
            "key_pem": key,
            "issued_ms": 0,
        },
    });
    std::fs::create_dir_all(state.parent().unwrap()).unwrap();
    std::fs::write(state, kept.to_string()).unwrap();
}

#[test]
fn a_kept_certificate_due_renewal_works_until_it_expires() {
    let home = tempfile::tempdir().unwrap();
    let relay = TcpListener::bind("127.0.0.1:0").unwrap();
    let (mut reaches, asked) = reaching(home.path(), &relay);
    let status = reaches.status.clone().unwrap();
    keep_certificate(reaches.state.as_ref().unwrap(), 90);
    let now = Arc::new(AtomicU64::new(days(75)));
    reaches.clock = Arc::new({
        let now = Arc::clone(&now);
        move || now.load(Ordering::SeqCst)
    });

    let desk = thread::spawn(move || reach(reaches).unwrap());
    let _control = answered(&relay);
    desk.join().unwrap();
    assert!(WebStatus::load(&status).unwrap().ready);
    let deadline = Instant::now() + PATIENCE;
    while asked.load(Ordering::SeqCst) == 0 {
        assert!(Instant::now() < deadline, "it never asked for a new one");
        thread::sleep(Duration::from_millis(10));
    }

    now.store(days(91), Ordering::SeqCst);
    // Asked until it shows, since nothing says when the desk starts to wait.
    let expired = status_when(&status, |shown| {
        retry_now(&status).unwrap();
        !shown.ready
    });
    assert_eq!(expired.address, Some(format!("https://{HOST}/mcp")));
    status_when(&status, |status| {
        status
            .problem
            .as_ref()
            .is_some_and(|problem| problem.starts_with("Couldn't get a certificate"))
    });
}

#[test]
fn a_kept_certificate_that_cannot_be_used_is_replaced() {
    for key in ["not a key", ""] {
        let home = tempfile::tempdir().unwrap();
        let relay = TcpListener::bind("127.0.0.1:0").unwrap();
        let (reaches, _) = reaching(home.path(), &relay);
        let status = reaches.status.clone().unwrap();
        let state = reaches.state.clone().unwrap();
        let made = rcgen::generate_simple_self_signed(vec![HOST.into()]).unwrap();
        let chain = match key {
            "" => "not a certificate".to_string(),
            _ => made.cert.pem(),
        };
        keep(&state, &chain, key);
        let desk = thread::spawn(move || reach(reaches).unwrap());
        let _control = answered(&relay);
        desk.join().unwrap();
        let failed = status_when(&status, |status| status.problem.is_some());
        assert!(!failed.ready);
    }
}

#[test]
fn a_certificates_problem_shows_again_once_the_relay_is_back() {
    let home = tempfile::tempdir().unwrap();
    let relay = TcpListener::bind("127.0.0.1:0").unwrap();
    let (reaches, _) = reaching(home.path(), &relay);
    let status = reaches.status.clone().unwrap();
    let desk = thread::spawn(move || reach(reaches).unwrap());
    let control = answered(&relay);
    desk.join().unwrap();
    let failed = status_when(&status, |status| status.problem.is_some());

    drop(control);
    status_when(&status, |status| {
        status.problem.as_deref() == Some("Lost the relay; reconnecting")
    });
    let _control = answered(&relay);
    status_when(&status, |status| *status == failed);
}

#[test]
fn trying_again_dials_a_relay_that_cannot_be_reached_at_once() {
    let home = tempfile::tempdir().unwrap();
    let relay = TcpListener::bind("127.0.0.1:0").unwrap();
    let (reaches, _) = reaching(home.path(), &relay);
    let status = reaches.status.clone().unwrap();
    thread::spawn(move || reach(reaches));
    // Hung up on four times, the desk waits eight seconds to dial again.
    for _ in 0..4 {
        drop(relay.accept().unwrap());
    }
    let (dialed, dials) = mpsc::channel();
    thread::spawn(move || dialed.send(relay.accept().is_ok()));
    // Asked until it dials, since nothing says when the desk starts to wait.
    let asked = Instant::now();
    while dials.try_recv().is_err() {
        retry_now(&status).unwrap();
        thread::sleep(Duration::from_millis(50));
    }
    assert!(
        asked.elapsed() < Duration::from_secs(5),
        "it dialed after {:?}",
        asked.elapsed()
    );
}

#[test]
fn a_relay_that_takes_a_desks_call_and_says_nothing_is_given_up_on() {
    let relay = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = plainly(&relay);
    let (dialed, ended) = mpsc::channel();
    thread::spawn(move || dialed.send(dial(&address, &[9; 32]).is_err()));
    let _silent = relay.accept().unwrap();
    assert_eq!(ended.recv_timeout(2 * PATIENCE), Ok(true));
}

#[test]
fn an_agent_that_goes_silent_in_its_handshake_is_hung_up_on() {
    let (mut tls, _) = connected(local());
    tls.conn.write_tls(&mut tls.sock).unwrap();
    tls.sock.set_read_timeout(Some(2 * PATIENCE)).unwrap();
    // The desk's side of the handshake, which the agent never answers.
    let mut said = Vec::new();
    tls.sock.read_to_end(&mut said).unwrap();
    assert!(!said.is_empty());
}

#[test]
fn an_agent_whose_connection_breaks_leaves_none_open_on_the_desk() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let (mut tls, _) = connected(listener.local_addr().unwrap());
    tls.write_all(b"asks").unwrap();
    let (mut asked, _) = listener.accept().unwrap();
    asked.set_read_timeout(Some(PATIENCE)).unwrap();
    asked.read_exact(&mut [0; 4]).unwrap();
    tls.sock.write_all(b"this is no TLS record").unwrap();
    assert_eq!(asked.read(&mut [0; 4]).unwrap(), 0);
}

/// An agent's TLS connection to an HTTP server that does `answering` and hangs
/// up, and what is sent once the desk holds nothing of it.
fn bridged_to(
    answering: impl FnOnce(TcpStream) + Send + 'static,
) -> (StreamOwned<ClientConnection, TcpStream>, mpsc::Receiver<()>) {
    let server = TcpListener::bind("127.0.0.1:0").unwrap();
    let local = server.local_addr().unwrap();
    thread::spawn(move || answering(server.accept().unwrap().0));

    let authority = Authority::new();
    let (chain, key) = authority.certified("desk.example");
    let certificates = Arc::new(Certificates::default());
    certificates.set(&chain, &key).unwrap();
    let front = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = front.local_addr().unwrap();
    let (over, ended) = mpsc::channel();
    thread::spawn(move || {
        let _ = bridged(
            front.accept().unwrap().0,
            &server_config(certificates),
            local,
        );
        let _ = over.send(());
    });

    let config = ClientConfig::builder_with_provider(Arc::new(
        rustls::crypto::aws_lc_rs::default_provider(),
    ))
    .with_safe_default_protocol_versions()
    .unwrap()
    .with_root_certificates(authority.roots())
    .with_no_client_auth();
    let name = ServerName::try_from("desk.example").unwrap();
    let connection = ClientConnection::new(Arc::new(config), name).unwrap();
    let mut tls = StreamOwned::new(connection, TcpStream::connect(address).unwrap());
    tls.write_all(b"GET").unwrap();
    (tls, ended)
}

#[test]
fn an_agent_that_never_hangs_up_is_hung_up_on_once_answered() {
    let (_silent, ended) = bridged_to(|mut asked| asked.read_exact(&mut [0; 3]).unwrap());
    assert_eq!(ended.recv_timeout(3 * PATIENCE), Ok(()));
}

#[test]
fn an_agent_that_takes_none_of_its_answer_is_hung_up_on() {
    let (_unread, ended) = bridged_to(|mut asked| {
        // More than the sockets between them hold.
        let _ = asked.write_all(&vec![7; 64 << 20]);
    });
    assert_eq!(ended.recv_timeout(6 * PATIENCE), Ok(()));
}

/// Whether the kernel checks that the peer of the connection from local
/// `port` is still there: its timer, in `/proc/net/tcp`, is keepalive's.
fn kept_alive(port: u16) -> bool {
    let table = std::fs::read_to_string("/proc/net/tcp").unwrap();
    table.lines().any(|line| {
        let fields: Vec<&str> = line.split_whitespace().collect();
        fields[1].ends_with(&format!(":{port:04X}")) && fields[5].starts_with("02:")
    })
}

#[test]
fn a_connection_opened_for_an_agent_notices_its_network_going() {
    let relay = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = plainly(&relay);
    let answering = thread::spawn(move || (answered(&relay), relay));
    let dialed = dial(&address, &[9; 32]).unwrap();
    let (mut control, relay) = answering.join().unwrap();
    let config = server_config(Arc::new(Certificates::default()));
    thread::spawn(move || serve(dialed, &address, &config, local()));
    let open = RelaySays::Open { token: "00".into() };
    writeln!(control, "{}", serde_json::to_string(&open).unwrap()).unwrap();
    let (_opened, desk) = relay.accept().unwrap();
    let deadline = Instant::now() + PATIENCE / 2;
    while !kept_alive(desk.port()) {
        assert!(Instant::now() < deadline, "nothing checks the connection");
        thread::sleep(Duration::from_millis(10));
    }
}
