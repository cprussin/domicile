//! The HTTP/1.1 under [`super::http`]: hands it whole requests and sends its
//! whole responses. Anyone may reach it, signed in or not, so it reads no
//! more than a request to it needs.

use std::cell::Cell;
use std::collections::VecDeque;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use domicile_protocol::{LogLevel, Subsystem};

/// The longest request line and headers read, together.
const MOST_HEAD_BYTES: u64 = 32 << 10;

/// The most headers read.
const MOST_HEADERS: usize = 100;

/// The most read past an answer that ends a connection.
const MOST_DRAINED_BYTES: u64 = 1 << 20;

/// The fewest bytes of an answer a client takes in a second.
const SLOWEST_BYTES: u64 = 32 << 10;

/// The headers said once at most: read another way by whoever passed the
/// request on, a second would make it another request.
const SAID_ONCE: [&str; 6] = [
    "Authorization",
    "Content-Length",
    "Host",
    "Mcp-Session-Id",
    "Origin",
    "Transfer-Encoding",
];

/// How long to wait after a connection could not be taken.
const TRY_AGAIN: Duration = Duration::from_millis(100);

/// What clients may hold, signed in or not.
#[derive(Clone, Copy)]
pub struct Limits {
    /// How long a client may take to send a whole request, its first from
    /// when it connects.
    pub patience: Duration,
    /// How long a client may keep its connection between requests. Longer
    /// than proxies do, so one doesn't send a request as this hangs up.
    pub rest: Duration,
    /// How many connections are open at once. One more ends the one that has
    /// waited longest for its client.
    pub connections: usize,
}

impl Default for Limits {
    fn default() -> Limits {
        Limits {
            patience: Duration::from_secs(30),
            rest: Duration::from_secs(180),
            connections: 128,
        }
    }
}

/// A client's connection.
pub trait Connection: Send + Sync + 'static {
    /// Send each write at once: Nagle's algorithm would hold a second until
    /// the first is acknowledged, which clients delay about 40 ms.
    fn send_at_once(&self) -> io::Result<()>;
    /// [`Read::read`], waiting `time` at most.
    fn read_within(&self, time: Duration, into: &mut [u8]) -> io::Result<usize>;
    /// [`Write::write`], waiting `time` at most.
    fn write_within(&self, time: Duration, bytes: &[u8]) -> io::Result<usize>;
    /// Send no more. It can still be read.
    fn finish(&self) -> io::Result<()>;
    /// Send and read no more, which ends the reads and writes that wait.
    fn end(&self) -> io::Result<()>;
}

/// A connection whose reads and writes, together, end by a deadline.
struct Timed<'a> {
    stream: &'a dyn Connection,
    until: Cell<Instant>,
}

impl Timed<'_> {
    /// Its reads and writes from now on have `time`.
    fn give(&self, time: Duration) {
        self.until.set(Instant::now() + time);
    }

    fn left(&self) -> io::Result<Duration> {
        let left = self.until.get().saturating_duration_since(Instant::now());
        if left.is_zero() {
            Err(io::ErrorKind::TimedOut.into())
        } else {
            Ok(left)
        }
    }
}

impl Read for &Timed<'_> {
    fn read(&mut self, into: &mut [u8]) -> io::Result<usize> {
        self.stream.read_within(self.left()?, into)
    }
}

impl Write for &Timed<'_> {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        self.stream.write_within(self.left()?, bytes)
    }

    fn flush(&mut self) -> io::Result<()> {
        // Nothing holds what is written.
        Ok(())
    }
}

/// The connections open at once.
struct Open {
    most: usize,
    held: Mutex<Held>,
}

struct Held {
    count: usize,
    /// Those that wait for their clients, to send a request or take an
    /// answer, the longest first. The others are being answered.
    waiting: VecDeque<Arc<dyn Connection>>,
}

/// A connection that is open until this is dropped.
struct Taken {
    stream: Arc<dyn Connection>,
    open: Arc<Open>,
}

impl Open {
    /// `stream`, if there is room for it or one that waits can make some.
    fn taken(self: &Arc<Self>, stream: Box<dyn Connection>) -> io::Result<Taken> {
        let mut held = self.held.lock().unwrap();
        if held.count >= self.most {
            let longest = held
                .waiting
                .pop_front()
                .ok_or_else(|| io::Error::other("too many are being answered"))?;
            // One already ended makes room too.
            let _ = longest.end();
        }
        held.count += 1;
        Ok(Taken {
            stream: stream.into(),
            open: Arc::clone(self),
        })
    }
}

impl Taken {
    fn waits(&self) {
        let mut held = self.open.held.lock().unwrap();
        held.waiting.push_back(Arc::clone(&self.stream));
    }

    fn is_answered(&self) {
        let mut held = self.open.held.lock().unwrap();
        held.waiting
            .retain(|stream| !Arc::ptr_eq(stream, &self.stream));
    }
}

impl Drop for Taken {
    fn drop(&mut self) {
        self.is_answered();
        self.open.held.lock().unwrap().count -= 1;
    }
}

pub struct Request {
    pub method: String,
    /// The path and query, still encoded.
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl Request {
    /// The first header named `name`, in any case.
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(field, _)| field.eq_ignore_ascii_case(name))
            .map(|(_, value)| value.as_str())
    }

    /// Whether the header `name`, a list, holds `item`.
    fn lists(&self, name: &str, item: &str) -> bool {
        self.headers
            .iter()
            .filter(|(field, _)| field.eq_ignore_ascii_case(name))
            .flat_map(|(_, list)| list.split(','))
            .any(|each| each.trim_matches([' ', '\t']).eq_ignore_ascii_case(item))
    }
}

pub struct Response {
    status: u16,
    headers: Vec<(&'static str, String)>,
    body: Vec<u8>,
}

impl Response {
    pub fn new(status: u16, content_type: &str, body: impl Into<Vec<u8>>) -> Response {
        Response {
            status,
            headers: Vec::new(),
            body: body.into(),
        }
        .with_header("Content-Type", content_type)
    }

    /// `value` is one line.
    pub fn with_header(mut self, name: &'static str, value: &str) -> Response {
        assert!(!value.contains(['\r', '\n']), "{name} is one line: {value}");
        self.headers.push((name, value.to_string()));
        self
    }

    fn sent(&self, mut stream: impl Write, body: bool, ends: bool) -> io::Result<()> {
        // The reason is for people, and may be empty.
        let mut bytes = format!("HTTP/1.1 {} \r\n", self.status).into_bytes();
        for (name, value) in &self.headers {
            bytes.extend(format!("{name}: {value}\r\n").bytes());
        }
        // A 204 has no body, so it says no length.
        if self.status != 204 {
            bytes.extend(format!("Content-Length: {}\r\n", self.body.len()).bytes());
        }
        if ends {
            bytes.extend(b"Connection: close\r\n");
        }
        bytes.extend(b"\r\n");
        if body {
            bytes.extend(&self.body);
        }
        stream.write_all(&bytes)
    }
}

/// Why a request was not read.
enum Unread {
    /// The client hung up or went quiet between requests.
    Done,
    /// It is answered without being read whole.
    Refused(Response),
    Io(io::Error),
}

impl Unread {
    fn refused(status: u16, why: &str) -> Unread {
        Unread::Refused(Response::new(status, "text/plain; charset=utf-8", why))
    }
}

impl From<io::Error> for Unread {
    fn from(why: io::Error) -> Unread {
        match why.kind() {
            io::ErrorKind::UnexpectedEof => Unread::refused(400, "The request was cut short."),
            _ if timed_out(&why) => Unread::refused(408, "The request took too long."),
            _ => Unread::Io(why),
        }
    }
}

fn timed_out(why: &io::Error) -> bool {
    matches!(
        why.kind(),
        io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut
    )
}

/// Answers requests, whoever sends them.
pub trait Answers: Send + Sync + 'static {
    /// The longest body `request`, which has none yet, may have, or its
    /// answer if it may have none.
    fn admitted(&self, request: &Request) -> Result<usize, Response>;
    fn answered(&self, request: &Request) -> io::Result<Response>;
}

/// Answers each request on the connections `accept` takes with `answers`,
/// each connection on a thread of its own, and calls `idle` when none has
/// come for `idle_every`. Fails only when it can't start.
pub fn serve(
    accept: impl Fn() -> io::Result<Box<dyn Connection>> + Send + 'static,
    limits: Limits,
    idle_every: Duration,
    idle: impl Fn(),
    answers: impl Answers,
) -> io::Result<()> {
    let answers = Arc::new(answers);
    let open = Arc::new(Open {
        most: limits.connections,
        held: Mutex::new(Held {
            count: 0,
            waiting: VecDeque::new(),
        }),
    });
    let (took, taken) = mpsc::channel();
    thread::Builder::new().spawn(move || {
        loop {
            let started = accept().and_then(|stream| {
                let taken = open.taken(stream)?;
                let answers = Arc::clone(&answers);
                let took = took.clone();
                thread::Builder::new().spawn(move || {
                    // One that broke off has no one to tell.
                    let _ = conversed(&taken, limits, &*answers, &|| {
                        let _ = took.send(());
                    });
                })
            });
            if let Err(why) = started {
                crate::said::say(
                    Subsystem::Agents,
                    LogLevel::Warn,
                    &format!("could not take an agent's connection: {why}"),
                );
                thread::sleep(TRY_AGAIN);
            }
        }
    })?;
    loop {
        match taken.recv_timeout(idle_every) {
            Ok(()) => {}
            Err(RecvTimeoutError::Timeout) => idle(),
            Err(RecvTimeoutError::Disconnected) => return Ok(()),
        }
    }
}

/// Answers the requests on `taken` until its client is done.
fn conversed(
    taken: &Taken,
    limits: Limits,
    answers: &impl Answers,
    took: &dyn Fn(),
) -> io::Result<()> {
    let stream = &*taken.stream;
    stream.send_at_once()?;
    taken.waits();
    let timed = Timed {
        stream,
        until: Cell::new(Instant::now()),
    };
    let mut reader = BufReader::new(&timed);
    let mut wait = limits.patience;
    loop {
        timed.give(wait);
        let (response, with_body, keeps) = match read(&mut reader, &timed, limits, answers) {
            Ok((request, keeps)) => {
                took();
                taken.is_answered();
                let response = answers.answered(&request).unwrap_or_else(|why| {
                    crate::said::say(
                        Subsystem::Agents,
                        LogLevel::Warn,
                        &format!("could not answer an agent: {why}"),
                    );
                    Response::new(500, "text/plain; charset=utf-8", "That failed.")
                });
                taken.waits();
                (response, request.method != "HEAD", keeps)
            }
            Err(Unread::Refused(response)) => (response, true, false),
            Err(Unread::Done) => return Ok(()),
            Err(Unread::Io(why)) => return Err(why),
        };
        let long = Duration::from_secs(response.body.len() as u64 / SLOWEST_BYTES);
        timed.give(limits.patience + long);
        response.sent(&timed, with_body, !keeps)?;
        if !keeps {
            // Closing on what the client still sends would reset the
            // connection, and it might not read its answer.
            stream.finish()?;
            timed.give(limits.patience);
            io::copy(&mut (&timed).take(MOST_DRAINED_BYTES), &mut io::sink())?;
            return Ok(());
        }
        wait = limits.rest;
    }
}

/// The next request, and whether another may follow it.
fn read(
    reader: &mut impl BufRead,
    mut timed: &Timed,
    limits: Limits,
    answers: &impl Answers,
) -> Result<(Request, bool), Unread> {
    match reader.fill_buf() {
        Ok([]) => return Err(Unread::Done),
        Ok(_) => timed.give(limits.patience),
        Err(why) if timed_out(&why) => return Err(Unread::Done),
        Err(why) => return Err(why.into()),
    }
    let (mut request, version) = headed(&head(reader)?)?;
    let length = length(&request, version)?;
    let most = answers.admitted(&request).map_err(Unread::Refused)?;
    if matches!(length, Length::Known(length) if length > most as u64) {
        return Err(too_large());
    }
    if version == 1 && request.lists("Expect", "100-continue") {
        timed.write_all(b"HTTP/1.1 100 Continue\r\n\r\n")?;
    }
    request.body = match length {
        Length::Known(length) => sized(reader, length, most)?,
        Length::Chunked => chunked(reader, most)?,
    };
    let keeps = version == 1 && !request.lists("Connection", "close");
    Ok((request, keeps))
}

/// The request line and headers, and the empty line that ends them.
fn head(reader: &mut impl BufRead) -> Result<Vec<u8>, Unread> {
    let mut head = Vec::new();
    let mut reader = reader.take(MOST_HEAD_BYTES);
    loop {
        let start = head.len();
        reader.read_until(b'\n', &mut head)?;
        match &head[start..] {
            // Empty lines may come before a request.
            b"\r\n" if start == 0 => head.clear(),
            b"\r\n" => return Ok(head),
            line if line.ends_with(b"\r\n") => {}
            line if line.ends_with(b"\n") => return Err(not_http()),
            _ if reader.limit() == 0 => {
                return Err(Unread::refused(431, "The request's headers are too long."))
            }
            _ => return Err(io::Error::from(io::ErrorKind::UnexpectedEof).into()),
        }
    }
}

/// The request `head` starts, with no body, and its HTTP/1 minor version.
fn headed(head: &[u8]) -> Result<(Request, u8), Unread> {
    let head = std::str::from_utf8(head).map_err(|_| not_http())?;
    let mut lines = head.split_terminator("\r\n");
    let mut asked = lines.next().unwrap_or_default().split(' ');
    let (Some(method), Some(url), Some(version), None) =
        (asked.next(), asked.next(), asked.next(), asked.next())
    else {
        return Err(not_http());
    };
    let version = match version {
        "HTTP/1.0" => 0,
        "HTTP/1.1" => 1,
        _ => return Err(not_http()),
    };
    if !is_a_token(method) || url.is_empty() || !url.bytes().all(|c| c.is_ascii_graphic()) {
        return Err(not_http());
    }
    let headers = lines
        .take_while(|line| !line.is_empty())
        .map(field)
        .collect::<Option<Vec<_>>>()
        .ok_or_else(not_http)?;
    if headers.len() > MOST_HEADERS {
        return Err(Unread::refused(431, "The request has too many headers."));
    }
    let said = |once: &str| {
        headers
            .iter()
            .filter(|(name, _)| name.eq_ignore_ascii_case(once))
            .count()
    };
    if SAID_ONCE.into_iter().any(|once| said(once) > 1) {
        return Err(Unread::refused(400, "The request says a header twice."));
    }
    Ok((
        Request {
            method: method.to_string(),
            url: url.to_string(),
            headers,
            body: Vec::new(),
        },
        version,
    ))
}

/// The name and value of a header's `line`. `None` for one that isn't, such as
/// one carried on from the line before, or with a space before its colon:
/// readers don't agree on what those say.
fn field(line: &str) -> Option<(String, String)> {
    let (name, value) = line.split_once(':')?;
    let value = value.trim_matches([' ', '\t']);
    let shown = !value.contains(|c: char| c.is_ascii_control() && c != '\t');
    (is_a_token(name) && shown).then(|| (name.to_string(), value.to_string()))
}

/// Whether `text` is a method or header's name.
fn is_a_token(text: &str) -> bool {
    !text.is_empty()
        && text
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"!#$%&'*+-.^_`|~".contains(&c))
}

/// The size a chunk's first `line` gives, before any extension.
fn chunk_size(line: &str) -> Option<u64> {
    let (size, _) = line.split_once(';').unwrap_or((line, ""));
    let digits = (1..=16).contains(&size.len()) && size.bytes().all(|c| c.is_ascii_hexdigit());
    digits.then(|| u64::from_str_radix(size, 16).expect("16 hex digits fit"))
}

fn not_http() -> Unread {
    Unread::refused(400, "The request is not HTTP.")
}

/// How long a body is.
enum Length {
    Known(u64),
    Chunked,
}

/// The length of the body `request`'s headers say follows.
fn length(request: &Request, version: u8) -> Result<Length, Unread> {
    match (
        request.header("Transfer-Encoding"),
        request.header("Content-Length"),
    ) {
        (None, None) => Ok(Length::Known(0)),
        (None, Some(length))
            if !length.is_empty() && length.bytes().all(|c| c.is_ascii_digit()) =>
        {
            // One too long for a number is too long to read.
            Ok(Length::Known(length.parse().unwrap_or(u64::MAX)))
        }
        // HTTP/1.0 has no chunks.
        (Some(encoding), None) if version == 1 && encoding.eq_ignore_ascii_case("chunked") => {
            Ok(Length::Chunked)
        }
        // Two answers to how long it is could each be believed by someone.
        _ => Err(Unread::refused(400, "The request's length isn't clear.")),
    }
}

/// `length` bytes, if that is no more than `most`.
fn sized(reader: &mut impl BufRead, length: u64, most: usize) -> Result<Vec<u8>, Unread> {
    let length = usize::try_from(length)
        .ok()
        .filter(|length| *length <= most)
        .ok_or_else(too_large)?;
    let mut body = vec![0; length];
    reader.read_exact(&mut body)?;
    Ok(body)
}

/// A body of no more than `most` bytes, in chunks.
fn chunked(reader: &mut impl BufRead, most: usize) -> Result<Vec<u8>, Unread> {
    let mut body = Vec::new();
    loop {
        let size = chunk_size(&line(reader)?).ok_or_else(not_http)?;
        if size == 0 {
            break;
        }
        body.extend(sized(reader, size, most - body.len())?);
        if !line(reader)?.is_empty() {
            return Err(not_http());
        }
    }
    // Trailers, which nothing here reads.
    let mut trailers = reader.take(MOST_HEAD_BYTES);
    loop {
        let line = line(&mut trailers)?;
        if line.is_empty() {
            return Ok(body);
        }
        field(&line).ok_or_else(not_http)?;
    }
}

/// A line of a chunked body, without what ends it.
fn line(reader: &mut impl BufRead) -> Result<String, Unread> {
    let mut line = Vec::new();
    reader.take(MOST_HEAD_BYTES).read_until(b'\n', &mut line)?;
    if !line.ends_with(b"\n") {
        return Err(io::Error::from(io::ErrorKind::UnexpectedEof).into());
    }
    line.strip_suffix(b"\r\n")
        .and_then(|line| std::str::from_utf8(line).ok())
        .filter(|line| !line.contains(|c: char| c.is_ascii_control() && c != '\t'))
        .map(str::to_string)
        .ok_or_else(not_http)
}

fn too_large() -> Unread {
    Unread::refused(413, "The request is too large.")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reads(head: &str) -> bool {
        headed(head.as_bytes()).is_ok()
    }

    #[test]
    fn a_request_reads_to_its_parts() {
        let head = b"POST /mcp?a=b HTTP/1.1\r\nHost: desk:1\r\nX-None:\r\nx-Tab:\t a b \r\n\r\n";
        let Ok((request, version)) = headed(head) else {
            panic!("it is a request");
        };
        assert_eq!(
            (request.method.as_str(), request.url.as_str(), version),
            ("POST", "/mcp?a=b", 1)
        );
        assert_eq!(request.header("host"), Some("desk:1"));
        assert_eq!(request.header("x-none"), Some(""));
        assert_eq!(request.header("X-Tab"), Some("a b"));
    }

    /// Read another way by whoever passed it on, it would be another request.
    #[test]
    fn a_request_that_could_be_read_two_ways_is_refused() {
        assert!(reads("GET / HTTP/1.1\r\nA: b\r\n\r\n"));
        for head in [
            "GET  / HTTP/1.1\r\n\r\n",
            "GET /\tHTTP/1.1\r\n\r\n",
            "GET / HTTP/1.1 \r\n\r\n",
            "GET / HTTP/2.0\r\n\r\n",
            "GET /\u{e9} HTTP/1.1\r\n\r\n",
            "G(T / HTTP/1.1\r\n\r\n",
            "GET / HTTP/1.1\r\nA : b\r\n\r\n",
            "GET / HTTP/1.1\r\nA: b\r\n c\r\n\r\n",
            "GET / HTTP/1.1\r\nA: b\rB: c\r\n\r\n",
            "GET / HTTP/1.1\r\nA: b\0\r\n\r\n",
            "GET / HTTP/1.1\r\nno colon\r\n\r\n",
            "GET / HTTP/1.1\r\n: b\r\n\r\n",
            "GET / HTTP/1.1\r\nA: b\nC: d\r\n\r\n",
            "GET / HTTP/1.1\r\nHost: a\r\nhost: b\r\n\r\n",
            "GET / HTTP/1.1\r\nOrigin: a\r\nOrigin: a\r\n\r\n",
        ] {
            assert!(!reads(head), "{head:?}");
        }
    }

    #[test]
    fn a_chunk_says_its_size_in_hex() {
        assert_eq!(chunk_size("1f"), Some(31));
        assert_eq!(chunk_size("0;why=not"), Some(0));
        assert_eq!(chunk_size("ffffffffffffffff"), Some(u64::MAX));
        for line in ["", "+1", "0x1", " 1", "1 ", "10000000000000000"] {
            assert_eq!(chunk_size(line), None, "{line:?}");
        }
    }
}
