//! `domicile agent`: an agent, such as `domicile mcp`'s, let in to see and
//! use the desk while the command runs. See `docs/AGENTS.md`.
//!
//! The command sends [`Request::Agent`] to the control socket, which lends
//! the connection to [`admit`]. That asks the compositor, which asks the
//! user, and forwards each [`Request::AgentDid`] the command sends and each
//! change the user makes to what it reaches. Either
//! side hanging up ends it: the command's takes the agent off the shell's
//! list, the compositor's hangs up on the command, after a
//! [`Response::Refused`] when the user refused or stopped it.

use std::io::{BufRead, Write};
use std::os::unix::net::UnixStream;
use std::path::Path;
use std::time::Duration;

use crate::compositor_socket::{agent, AgentTold, CompositorError, HeldAgent};
use crate::control::Admission;
use crate::lending::{self, Lending};
use domicile_control::{to_line, Request, Response};

/// How long the user has to answer: the compositor's minute, and some.
pub const DECIDING_WITHIN: Duration = Duration::from_secs(75);

/// `domicile agent`'s exit code once the user refuses the agent, or stops it
/// from the shell. Any other failure is the desktop being away, which
/// `domicile mcp` asks again after.
pub const STOPPED: u8 = 3;

/// Holds the agent `admission` asks for, from the compositor at `chrome`,
/// until either side hangs up. `patience` covers the user deciding. An agent
/// the user was not asked about is told [`Response::NotAsked`], since a
/// [`Response::Refused`] says they refused it.
pub fn admit(admission: Admission, chrome: &Path, patience: Duration) {
    let Admission {
        agent: name,
        sign_in,
        pass,
        lines,
        client,
    } = admission;
    let held = agent(chrome, &name, sign_in, false, pass, Some(patience));
    match &held {
        Ok(_) | Err(CompositorError::Refused { .. }) => {}
        Err(CompositorError::NotAsked { why }) => {
            // The client may be gone already; there is no one else to tell.
            let _ =
                (&client).write_all(to_line(&Response::NotAsked { why: why.clone() }).as_bytes());
            return;
        }
        Err(why) => {
            crate::launcher_log::warn(&format!("{name} was not let in: {why}"));
            return;
        }
    }
    lending::serve(held, client, lines, |line| {
        format!("an agent's client sent '{line}', so it was let go")
    });
}

// Each change the user makes is told to the client as another
// `Response::Agent`, and the shell stopping it as a `Response::Refused`.
impl Lending for HeldAgent {
    fn answer(&self) -> Response {
        Response::Agent {
            reach: self.reach().clone(),
            session: self.session(),
        }
    }

    fn watch(&self, client: &mut UnixStream) {
        loop {
            let (told, over) = match self.changed() {
                AgentTold::Reach(reach) => {
                    let session = self.session();
                    (Response::Agent { reach, session }, false)
                }
                AgentTold::Stopped => {
                    let why = "the agent was stopped from the desktop".to_string();
                    (Response::Refused { why }, true)
                }
                AgentTold::Gone => break,
            };
            if client.write_all(to_line(&told).as_bytes()).is_err() || over {
                break;
            }
        }
    }

    fn heard(&self, request: Request) -> Option<bool> {
        match request {
            Request::AgentDid { said } => Some(self.did(said).is_ok()),
            _ => None,
        }
    }

    fn give_back(&self) {
        HeldAgent::give_back(self);
    }
}

/// Sends a [`Request::AgentDid`] to `to` for each line of `typed`, until it
/// ends. A blank line is skipped.
pub fn forward_actions(typed: impl BufRead, mut to: impl Write) -> std::io::Result<()> {
    for line in typed.lines() {
        let line = line?;
        let said = line.trim();
        if said.is_empty() {
            continue;
        }
        to.write_all(
            to_line(&Request::AgentDid {
                said: said.to_string(),
            })
            .as_bytes(),
        )?;
    }
    Ok(())
}
