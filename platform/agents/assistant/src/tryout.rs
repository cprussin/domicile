//! Running a desktop where the user can't see it, to find what is wrong with
//! it first.
//!
//! It runs on a `domicile` of its own with no screen, in an empty home, off the
//! user's session and off the network: all it can load is [`SAMPLES`], from
//! here. So a desktop the user has not seen reaches nothing of theirs and tells
//! nobody anything.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, SocketAddr, TcpListener, TcpStream};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use domicile_host::shell_answers::{saved_file, Answers, ShellAnswers};
use domicile_xdg::base_dirs::BaseDir;
use tempfile::TempDir;

use crate::desktops::ENTRY;
use crate::hidden_desk::hidden;

/// How long a desktop has to build and come up. The first build is the
/// slowest.
const UP: Duration = Duration::from_secs(90);

/// How long each request to it gets.
const ANSWERS: Duration = Duration::from_secs(15);

/// How long its windows have to be drawn, and its mistakes to show.
const SETTLES: Duration = Duration::from_secs(2);

/// How long it has to stop by itself.
const STOPS: Duration = Duration::from_secs(5);

const OFTEN: Duration = Duration::from_millis(50);

/// The most errors told, since one can repeat with each frame, and how much of
/// each.
const MOST_ERRORS: usize = 10;
const LONGEST_ERROR: usize = 600;

const SCREEN: &str = "1280x800";

/// A desktop with nothing on it.
const EMPTY: &str = "empty.js";

/// The windows open on it: address, title and page.
const SAMPLES: [(&str, &str, &str); 3] = [
    ("http://notes.example/", "Notes", "<h1>Trip to the coast</h1><p>Pack the blue tent.</p><p>Book the ferry.</p>"),
    ("http://mail.example/", "Mail", "<h1>Inbox</h1><p><b>Dana</b> Lunch on Friday?</p><p><b>Lee</b> The photos are in</p>"),
    ("http://photos.example/", "Photos", "<h1>Photos</h1><div style='height:60vh;background:linear-gradient(#8fc7e8,#f3d9a4 60%,#4f8f6b)'></div>"),
];

/// How a desktop did.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Tried {
    /// What its page reported going wrong.
    pub errors: Vec<String>,
    /// A PNG of it with a few windows open.
    pub picture: Vec<u8>,
}

/// Something that runs a desktop to see how it does.
pub trait Tries {
    /// Runs the desktop in `project`, or says why it does not run.
    fn try_out(&self, project: &Path) -> Result<Tried, String>;

    /// Switches the user's own desk to it, until they keep it or go back.
    /// Waits for them if Domicile asks about it first.
    fn show(&self, project: &Path) -> Result<(), String>;
}

/// A new `domicile` command.
pub type Domicile = Arc<dyn Fn() -> Command + Send + Sync>;

/// Tries desktops with a `domicile`. Cloned to end it from another thread.
#[derive(Clone)]
pub struct TryOut {
    domicile: Domicile,
    /// Kept between tries, so only the first builds everything.
    cache: PathBuf,
    now: Arc<Mutex<Now>>,
}

#[derive(Default)]
enum Now {
    #[default]
    Free,
    /// A program, and the home it runs in, if that is its own: gone only once
    /// the program is, as it can write there until then.
    Running(Child, Option<Arc<TempDir>>),
    Ended,
}

impl TryOut {
    pub fn new(domicile: Domicile, cache: PathBuf) -> TryOut {
        TryOut {
            domicile,
            cache,
            now: Arc::default(),
        }
    }

    /// Stops the desktop that runs, and runs no other.
    pub fn end(&self) {
        let last = std::mem::replace(&mut *self.now(), Now::Ended);
        stop(last);
    }

    fn now(&self) -> MutexGuard<'_, Now> {
        self.now.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Takes `child`, in `home`, on, to be stopped with the rest.
    fn holds(&self, child: Child, home: Option<Arc<TempDir>>) -> Result<(), String> {
        let mut now = self.now();
        match *now {
            Now::Ended => {
                stop(Now::Running(child, home));
                Err(STOPPED.to_string())
            }
            Now::Free | Now::Running(..) => {
                *now = Now::Running(child, home);
                Ok(())
            }
        }
    }

    /// Lets go of what runs, or says that it was stopped from outside.
    fn frees(&self) -> Result<Now, String> {
        let mut now = self.now();
        match *now {
            Now::Ended => Err(STOPPED.to_string()),
            Now::Free | Now::Running(..) => Ok(std::mem::take(&mut *now)),
        }
    }

    /// Whether the desktop still runs.
    fn runs(&self) -> bool {
        match &mut *self.now() {
            Now::Running(child, _) => matches!(child.try_wait(), Ok(None)),
            Now::Free | Now::Ended => false,
        }
    }

    fn look(&self, project: &Path) -> Result<Tried, String> {
        std::fs::create_dir_all(&self.cache).map_err(broke)?;
        let samples = Samples::serve().map_err(broke)?;
        let home = Home::new(self, project, samples.at).map_err(broke)?;

        let mut child = home
            .domicile(None)
            .arg(home.empty())
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(broke)?;
        let says = Lines::of(child.stdout.take().expect("its stdout is piped"));
        let log = Lines::of(child.stderr.take().expect("its stderr is piped"));
        self.holds(child, Some(Arc::clone(&home.dir)))?;

        let up = until(UP, || match says.find("domicile is up.") {
            Some(line) => Some(Some(line)),
            None => (!self.runs()).then_some(None),
        })
        .ok_or("It did not start in time.")?;
        let Some(up) = up else {
            return Err(log.why_not());
        };
        let socket = up
            .split_whitespace()
            .find_map(|word| word.strip_prefix("DOMICILE_SOCK="))
            .ok_or("It came up without a control socket.")?;

        let _screen = home.screen(socket)?;
        let entry = project.join(ENTRY);
        let entry = entry.to_str().ok_or("Its path is not text.")?;
        home.asks(socket, &["load-shell", entry], UP)?;
        for (address, _, _) in SAMPLES {
            home.asks(socket, &["open", address], ANSWERS)?;
        }
        thread::sleep(SETTLES);
        let picture = home.dir.path().join("desktop.png");
        let to = picture.to_str().expect("a temporary path is text");
        home.asks(socket, &["screenshot", "--fit", "1280", to], ANSWERS)?;
        if !self.runs() {
            return Err(log.why_not());
        }
        Ok(Tried {
            errors: log.errors(),
            picture: std::fs::read(&picture).map_err(broke)?,
        })
    }
}

const STOPPED: &str = "It was stopped.";

impl Tries for TryOut {
    fn try_out(&self, project: &Path) -> Result<Tried, String> {
        let tried = self.look(project);
        stop(self.frees()?);
        tried
    }

    fn show(&self, project: &Path) -> Result<(), String> {
        let mut child = (self.domicile)()
            .arg("try-shell")
            .arg(project.join(ENTRY))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(broke)?;
        let log = Lines::of(child.stderr.take().expect("its stderr is piped"));
        self.holds(child, None)?;
        while self.runs() {
            thread::sleep(OFTEN);
        }
        match self.frees()? {
            Now::Running(child, _) => how_it_went(child, &log),
            Now::Free | Now::Ended => unreachable!("only `frees` lets go of what is held"),
        }
    }
}

/// How `child` ended, or that it did not and is stopped now.
fn how_it_went(mut child: Child, log: &Lines) -> Result<(), String> {
    match child.try_wait().map_err(broke)? {
        Some(status) if status.success() => Ok(()),
        Some(_) => Err(log.why_not()),
        None => {
            stop(Now::Running(child, None));
            Err("It took too long to answer.".to_string())
        }
    }
}

/// Stops the desktop, which ends all it started when asked nicely.
fn stop(now: Now) {
    let Now::Running(mut child, _home) = now else {
        return;
    };
    if matches!(child.try_wait(), Ok(None)) {
        let id = libc::pid_t::try_from(child.id()).expect("a process id fits");
        // SAFETY: it is a child not yet waited for, so the id is still its own.
        unsafe { libc::kill(id, libc::SIGTERM) };
        if until(STOPS, || child.try_wait().ok().flatten()).is_none() {
            // Gone already is as good.
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

/// The home of a desktop that is tried, and what runs in it.
struct Home {
    dir: Arc<TempDir>,
    domicile: Domicile,
    cache: PathBuf,
    engine_args: String,
}

impl Home {
    fn new(tries: &TryOut, project: &Path, samples: SocketAddr) -> std::io::Result<Home> {
        let dir = tempfile::Builder::new().prefix("desktop-").tempdir()?;
        let run = dir.path().join("run");
        std::fs::create_dir(&run)?;
        std::fs::set_permissions(&run, std::fs::Permissions::from_mode(0o700))?;
        // What a launcher finds. Starting one does nothing.
        let apps = dir.path().join("data/applications");
        std::fs::create_dir_all(&apps)?;
        for (_, name, _) in SAMPLES {
            std::fs::write(
                apps.join(format!("{name}.desktop")),
                format!("[Desktop Entry]\nType=Application\nName={name}\nExec=true\n"),
            )?;
        }
        // It starts on this, so that what is wrong with the desktop is what
        // `load-shell` says.
        std::fs::write(dir.path().join(EMPTY), "export const Shell = () => {};\n")?;
        // Nobody is there to be asked whether to run them.
        let state = dir
            .path()
            .join(BaseDir::State.under_home())
            .join("domicile");
        let mut answers = ShellAnswers::load(saved_file(state))?;
        for shell in [dir.path(), project] {
            answers.record(&shell.to_string_lossy(), Answers::new())?;
        }
        // Every request goes to the samples, which pass nothing on. A call's
        // (WebRTC) would go around them, or look up a name of the page's
        // choosing, unless told not to.
        let engine_args = format!(
            "--proxy-server={samples} --proxy-bypass-list=<-loopback> \
             --webrtc-ip-handling-policy=disable_non_proxied_udp \
             \"--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1\""
        );
        Ok(Home {
            dir: Arc::new(dir),
            domicile: Arc::clone(&tries.domicile),
            cache: tries.cache.clone(),
            engine_args,
        })
    }

    fn empty(&self) -> PathBuf {
        self.dir.path().join(EMPTY)
    }

    /// `domicile`, with nothing of the user's session, talking to the desktop at
    /// `socket` if there is one.
    fn domicile(&self, socket: Option<&str>) -> Command {
        hidden(
            (self.domicile)(),
            self.dir.path(),
            &self.cache,
            &self.engine_args,
            socket,
        )
    }

    /// Runs `arguments` on the desktop at `socket`, or says why they failed.
    fn asks(&self, socket: &str, arguments: &[&str], limit: Duration) -> Result<(), String> {
        let mut child = self
            .domicile(Some(socket))
            .args(arguments)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(broke)?;
        let log = Lines::of(child.stderr.take().expect("its stderr is piped"));
        let _ = until(limit, || child.try_wait().ok().flatten());
        how_it_went(child, &log)
    }

    /// Gives the desktop at `socket` a screen, there until it is dropped.
    fn screen(&self, socket: &str) -> Result<Screen, String> {
        // It takes a screen once its first page is there.
        until(ANSWERS, || {
            let mut child = self
                .domicile(Some(socket))
                .args(["monitor", "preview", SCREEN])
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
                .ok()?;
            let says = Lines::of(child.stdout.take().expect("its stdout is piped"));
            let mut screen = Screen(child);
            until(ANSWERS, || match says.find("virtual-") {
                Some(_) => Some(true),
                None => (!matches!(screen.0.try_wait(), Ok(None))).then_some(false),
            })
            .is_some_and(|there| there)
            .then_some(screen)
        })
        .ok_or_else(|| "It came up, but would not take a screen.".to_string())
    }
}

/// The `domicile monitor preview` that holds a screen.
struct Screen(Child);

impl Drop for Screen {
    fn drop(&mut self) {
        // Gone already is as good.
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// The lines a program has written so far.
#[derive(Clone)]
struct Lines(Arc<Mutex<Vec<String>>>);

impl Lines {
    fn of(from: impl Read + Send + 'static) -> Lines {
        let lines = Lines(Arc::default());
        let to = lines.clone();
        thread::spawn(move || {
            let mut from = BufReader::new(from);
            let mut line = Vec::new();
            while matches!(from.read_until(b'\n', &mut line), Ok(1..)) {
                let text = String::from_utf8_lossy(&line).trim_end().to_string();
                to.all().push(text);
                line.clear();
            }
        });
        lines
    }

    fn all(&self) -> MutexGuard<'_, Vec<String>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn find(&self, start: &str) -> Option<String> {
        self.all()
            .iter()
            .find(|line| line.starts_with(start))
            .cloned()
    }

    /// Why a desktop that ended did: what it said from its error on.
    fn why_not(&self) -> String {
        // What it wrote last can still be on its way.
        let said = until(Duration::from_secs(1), || {
            let lines = self.all();
            let from = lines.iter().position(|line| line.starts_with("error:"))?;
            Some(lines[from..].join("\n"))
        });
        match said {
            Some(said) => cut(&said, LONGEST_ERROR * 4),
            None => "It ended without saying why.".to_string(),
        }
    }

    /// What the desktop's page reported, each once.
    fn errors(&self) -> Vec<String> {
        let mut errors: Vec<String> = Vec::new();
        for line in self.all().iter() {
            let told = line
                .split_once(":ERROR:CONSOLE:")
                .and_then(|(_, rest)| rest.split_once("] "))
                .map(|(_, message)| message)
                .filter(|message| message.contains("source: domicile://shell-"))
                .map(|message| cut(message, LONGEST_ERROR));
            if let Some(told) = told.filter(|told| !errors.contains(told)) {
                errors.push(told);
            }
        }
        errors.truncate(MOST_ERRORS);
        errors
    }
}

fn cut(text: &str, longest: usize) -> String {
    match text.char_indices().nth(longest) {
        Some((end, _)) => format!("{}…", &text[..end]),
        None => text.to_string(),
    }
}

/// The proxy a desktop that is tried goes through, which answers for
/// [`SAMPLES`] and reaches nothing else.
struct Samples {
    at: SocketAddr,
    done: Arc<AtomicBool>,
    serving: Option<JoinHandle<()>>,
}

impl Samples {
    fn serve() -> std::io::Result<Samples> {
        let listener = TcpListener::bind("127.0.0.1:0")?;
        let at = listener.local_addr()?;
        let done = Arc::new(AtomicBool::new(false));
        let ends = Arc::clone(&done);
        let serving = thread::spawn(move || {
            for client in listener.incoming() {
                if ends.load(Ordering::Relaxed) {
                    return;
                }
                if let Ok(client) = client {
                    // One that opens a connection ahead of need says nothing
                    // for a while.
                    thread::spawn(move || answer(&client));
                }
            }
        });
        Ok(Samples {
            at,
            done,
            serving: Some(serving),
        })
    }
}

impl Drop for Samples {
    fn drop(&mut self) {
        self.done.store(true, Ordering::Relaxed);
        // Wakes it up to see that it is done.
        if TcpStream::connect(self.at).is_ok() {
            if let Some(serving) = self.serving.take() {
                let _ = serving.join();
            }
        }
    }
}

fn answer(client: &TcpStream) {
    // A client gone is one that needs no answer.
    let _ = client.set_read_timeout(Some(ANSWERS));
    let mut asked = String::new();
    let mut from = BufReader::new(client.take(64 * 1024));
    if from.read_line(&mut asked).is_err() {
        return;
    }
    let mut header = String::new();
    while matches!(from.read_line(&mut header), Ok(3..)) {
        header.clear();
    }
    let page = SAMPLES
        .iter()
        .find(|(address, _, _)| asked.starts_with(&format!("GET {address} ")));
    let (status, body) = match page {
        Some((_, title, body)) => (
            "200 OK",
            format!(
                "<!doctype html><meta charset=utf-8><title>{title}</title>\
                 <body style='font:16px sans-serif;margin:32px;background:#fff;color:#222'>{body}"
            ),
        ),
        None => ("404 Not Found", String::new()),
    };
    let mut to = client;
    let _ = write!(
        to,
        "HTTP/1.1 {status}\r\ncontent-type: text/html\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = client.shutdown(Shutdown::Write);
}

/// What `found` finds within `limit`.
fn until<T>(limit: Duration, mut found: impl FnMut() -> Option<T>) -> Option<T> {
    let deadline = Instant::now() + limit;
    loop {
        if let Some(found) = found() {
            return Some(found);
        }
        if Instant::now() > deadline {
            return None;
        }
        thread::sleep(OFTEN);
    }
}

fn broke(why: std::io::Error) -> String {
    format!("The desktop can't be tried here: {why}")
}
