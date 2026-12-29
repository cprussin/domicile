//! `domicile debug-pipe`: a script, such as a Playwright one, let in to drive
//! the desk's browser windows over the DevTools Protocol while the command
//! runs. See `docs/PLAYWRIGHT.md`.
//!
//! The command sends [`Request::DebugPipe`](domicile_control::Request) to the
//! control socket, which lends the connection to [`drive`]. That lets the
//! script in as [`crate::agent_lending`] does an agent, opens the engine's
//! pipe for its session, and carries messages between the two. It ends when
//! either hangs up, the user or the config stops the script, or the user
//! narrows what it reaches: the pipe reaches every page, so it takes the
//! whole desk.
//!
//! The shell's page holds the titles and addresses of the windows it shows,
//! which private ones keep from every agent. So a script with that page is
//! refused while one is open, and ends when one opens.

use std::io::{self, BufRead, BufReader, Write};
use std::net::Shutdown;
use std::os::unix::net::UnixStream;
use std::path::Path;
use std::time::Duration;

use domicile_control::{to_line, Response};
use domicile_protocol::{AgentReach, HostMessage, WatchTopic};

use crate::command_socket::debug_pipe;
use crate::compositor_socket::{agent, watch, AgentTold, HeldAgent};
use crate::control::Driving;
use crate::launcher_log;

/// Why a script the user let reach only some windows is refused.
const NOT_THE_WHOLE_DESK: &str = "a script drives every browser window, so it needs the entire \
                                  desktop, and you let it reach only some windows";

/// Why a script is refused the shell's page.
const A_PRIVATE_WINDOW: &str = "the shell's page shows a private window's title and address: \
                                close your private windows, or leave the shell's page out";

/// The sockets of the desktop a script drives.
#[derive(Debug, Clone, Copy)]
pub struct Desk<'a> {
    /// The compositor's, which asks the user.
    pub chrome: &'a Path,
    /// The engine's, whose pages it drives.
    pub engine: &'a Path,
}

/// How long each side of the desk has to answer.
#[derive(Debug, Clone, Copy)]
pub struct Patience {
    /// The user, deciding whether to let it in.
    pub deciding: Duration,
    /// The engine, opening its pipe.
    pub opening: Duration,
}

/// Carries `driving`'s DevTools Protocol messages to and from `desk`'s engine
/// once the user lets it in, or tells it why not, until either side ends it.
pub fn drive(driving: Driving, desk: Desk, patience: Patience) {
    let Driving {
        agent: name,
        shell,
        lines,
        mut client,
    } = driving;
    match opened(&name, shell, desk, patience) {
        Ok(opened) => {
            let answer = to_line(&Response::Agent {
                reach: opened.held.reach().clone(),
                session: opened.held.session(),
            });
            launcher_log::info(&format!("'{name}' drives this desktop's pages"));
            // A client gone already ends the carrying at once.
            let _ = client.write_all(answer.as_bytes());
            carry(opened, lines, &client);
            launcher_log::info(&format!("'{name}' stopped driving this desktop's pages"));
        }
        Err(why) => {
            // The client may be gone already; there is no one else to tell.
            let _ = client.write_all(to_line(&Response::Refused { why }).as_bytes());
        }
    }
}

/// A script let in, and the engine's end of its pipe.
struct Opened {
    held: HeldAgent,
    engine: UnixStream,
    /// The engine's messages. It may have sent some with its answer.
    said: BufReader<UnixStream>,
    /// The desk's windows as they change, for a script with the shell's page.
    windows: Option<Windows>,
}

/// Lets `name` in and opens the engine's pipe for it, or says why not.
fn opened(name: &str, shell: bool, desk: Desk, patience: Patience) -> Result<Opened, String> {
    let held = agent(desk.chrome, name, None, true, None, Some(patience.deciding))
        .map_err(|why| why.to_string())?;
    match held.reach() {
        AgentReach::Desk => {
            let windows = shell
                .then(|| no_private_window(desk.chrome, patience.opening))
                .transpose()?;
            let said = debug_pipe(desk.engine, held.session(), shell, patience.opening)
                .map_err(|why| why.to_string())?;
            let engine = said
                .get_ref()
                .try_clone()
                .map_err(|why| format!("cannot keep the engine's pipe: {why}"))?;
            Ok(Opened {
                held,
                engine,
                said,
                windows,
            })
        }
        AgentReach::Windows { .. } => Err(NOT_THE_WHOLE_DESK.to_string()),
    }
}

/// The desk's window lists, one on every change.
struct Windows {
    lists: BufReader<UnixStream>,
    /// What `lists` reads, to hang up on.
    stream: UnixStream,
}

/// The desk's windows as they change from here on, or why not when one is
/// private already.
fn no_private_window(chrome: &Path, patience: Duration) -> Result<Windows, String> {
    let unwatched = |why: io::Error| format!("cannot watch for private windows: {why}");
    let stream = watch(chrome, &[WatchTopic::Windows]).map_err(|why| why.to_string())?;
    stream.set_read_timeout(Some(patience)).map_err(unwatched)?;
    let mut lists = BufReader::new(stream.try_clone().map_err(unwatched)?);
    match next_has_private(&mut lists) {
        Some(false) => {}
        Some(true) => return Err(A_PRIVATE_WINDOW.to_string()),
        None => return Err("cannot tell whether a private window is open".to_string()),
    }
    stream.set_read_timeout(None).map_err(unwatched)?;
    Ok(Windows { lists, stream })
}

/// Whether the next of the window `lists` has a private one, or `None` when
/// it can't be read.
fn next_has_private(lists: &mut BufReader<UnixStream>) -> Option<bool> {
    let mut said = String::new();
    lists.read_line(&mut said).ok()?;
    match serde_json::from_str(&said) {
        Ok(HostMessage::WindowList { windows }) => {
            Some(windows.iter().any(|window| window.private))
        }
        _ => None,
    }
}

/// Copies each side's messages to the other until one hangs up the script no
/// longer has the whole desk, or a private window opens in the shell's page it
/// has, then hangs up on every side.
fn carry(opened: Opened, mut asked: BufReader<UnixStream>, client: &UnixStream) {
    let Opened {
        held,
        engine,
        mut said,
        windows,
    } = opened;
    let (mut lists, watching) = windows
        .map(|Windows { lists, stream }| (lists, stream))
        .unzip();
    // Hangs up on every side, so both copies and the wait end. A side already
    // gone needs nothing.
    let hang_up = || {
        let _ = client.shutdown(Shutdown::Both);
        let _ = engine.shutdown(Shutdown::Both);
        if let Some(watching) = &watching {
            let _ = watching.shutdown(Shutdown::Both);
        }
        held.give_back();
    };
    // A copy's error is that side hanging up, the usual way one ends.
    std::thread::scope(|scope| {
        scope.spawn(|| {
            let _ = io::copy(&mut asked, &mut &engine);
            hang_up();
        });
        scope.spawn(|| {
            while let AgentTold::Reach(AgentReach::Desk) = held.changed() {}
            hang_up();
        });
        if let Some(lists) = &mut lists {
            scope.spawn(|| {
                while next_has_private(lists) == Some(false) {}
                hang_up();
            });
        }
        let _ = io::copy(&mut said, &mut &*client);
        hang_up();
    });
}
