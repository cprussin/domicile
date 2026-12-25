//! Working the desk: a client of `domicile mcp --ask-first`.

use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{Arc, Mutex, PoisonError};

use serde_json::{json, Value};

use crate::Failure;

/// The version of the Model Context Protocol asked for.
const PROTOCOL: &str = "2025-06-18";

/// What the desk calls the assistant, in its bar and its questions.
const NAME: &str = "Assistant";

/// The client's version, which the protocol wants and the desk ignores.
const VERSION: &str = "1";

/// A step the desk asks about before it runs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Step {
    /// What it does, in a short phrase.
    pub what: String,
    pub kind: Kind,
    /// The steps a yes could cover from here on, in words, if the desk says a
    /// yes to this one may.
    pub again: Option<String>,
}

/// What the desk knows of a step.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    /// It sends, pays or deletes.
    Known,
    /// It could do anything `what` says.
    Unread,
    /// It gives a site an address or text of the model's choosing.
    Carries,
}

/// What a tool answered.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Outcome {
    /// Its text and pictures, as the protocol passes them.
    pub content: Vec<Value>,
    pub failed: bool,
}

impl Outcome {
    /// A tool's failure, told to the model as `why`.
    pub fn refused(why: &str) -> Outcome {
        Outcome {
            content: vec![json!({"type": "text", "text": why})],
            failed: true,
        }
    }
}

/// Something with tools. `allows` is asked before each risky step.
pub trait Works {
    /// How the tools work together, for the model.
    fn guide(&self) -> &str;

    /// The tools, as the protocol lists them.
    fn tools(&mut self) -> Result<Vec<Value>, Failure>;

    fn call(
        &mut self,
        tool: &str,
        arguments: &Value,
        allows: &mut dyn FnMut(&Step) -> bool,
    ) -> Result<Outcome, Failure>;
}

/// A desk's tools, over the protocol's stdio transport.
pub struct Desk<R, W> {
    from: R,
    to: W,
    asked: u64,
    guide: String,
}

impl<R: BufRead, W: Write> Desk<R, W> {
    /// Greets the server on the other end of `from` and `to`.
    pub fn greet(from: R, to: W) -> Result<Desk<R, W>, Failure> {
        let mut desk = Desk {
            from,
            to,
            asked: 0,
            guide: String::new(),
        };
        let greeting = json!({
            "protocolVersion": PROTOCOL,
            "capabilities": {"elicitation": {}},
            "clientInfo": {"name": NAME, "version": VERSION},
        });
        let greeted = desk.request("initialize", &greeting, &mut |_| false)?;
        desk.guide = greeted["instructions"]
            .as_str()
            .unwrap_or_default()
            .to_string();
        desk.send(&json!({"jsonrpc": "2.0", "method": "notifications/initialized"}))?;
        Ok(desk)
    }

    /// Asks for `method`, answering what the desk asks meanwhile.
    fn request(
        &mut self,
        method: &str,
        params: &Value,
        allows: &mut dyn FnMut(&Step) -> bool,
    ) -> Result<Value, Failure> {
        self.asked += 1;
        let id = self.asked;
        self.send(&json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params}))?;
        loop {
            let mut line = String::new();
            if self.from.read_line(&mut line).map_err(gone)? == 0 {
                return Err(Failure::Desk("it went away".into()));
            }
            let message: Value = serde_json::from_str(&line).map_err(gone)?;
            if message["method"] == "elicitation/create" {
                let step = Step {
                    what: message["params"]["message"]
                        .as_str()
                        .unwrap_or_default()
                        .to_string(),
                    kind: match message["params"]["_meta"]["com.domicile-desktop/step"].as_str() {
                        Some("unread") => Kind::Unread,
                        Some("carries") => Kind::Carries,
                        // One the assistant has no name for is the user's to
                        // judge.
                        _ => Kind::Known,
                    },
                    again: message["params"]["_meta"]["com.domicile-desktop/again"]
                        .as_str()
                        .map(str::to_string),
                };
                let result = match allows(&step) {
                    true => json!({"action": "accept", "content": {}}),
                    false => json!({"action": "decline"}),
                };
                self.send(&json!({"jsonrpc": "2.0", "id": message["id"], "result": result}))?;
            } else if message["id"] == id {
                return match message.get("error") {
                    Some(error) => Err(Failure::Desk(
                        error["message"].as_str().unwrap_or_default().to_string(),
                    )),
                    None => Ok(message["result"].clone()),
                };
            }
        }
    }

    fn send(&mut self, message: &Value) -> Result<(), Failure> {
        writeln!(self.to, "{message}")
            .and_then(|()| self.to.flush())
            .map_err(gone)
    }
}

impl<R: BufRead, W: Write> Works for Desk<R, W> {
    fn guide(&self) -> &str {
        &self.guide
    }

    fn tools(&mut self) -> Result<Vec<Value>, Failure> {
        let listed = self.request("tools/list", &json!({}), &mut |_| false)?;
        Ok(listed["tools"].as_array().cloned().unwrap_or_default())
    }

    fn call(
        &mut self,
        tool: &str,
        arguments: &Value,
        allows: &mut dyn FnMut(&Step) -> bool,
    ) -> Result<Outcome, Failure> {
        let params = json!({"name": tool, "arguments": arguments});
        let result = self.request("tools/call", &params, allows)?;
        Ok(Outcome {
            content: result["content"].as_array().cloned().unwrap_or_default(),
            failed: result["isError"] == true,
        })
    }
}

/// The `domicile mcp` a turn works through, ended with the last of it, so the
/// desk lets go of the assistant's seat. Cloned to end it from another thread,
/// which ends the call under way too.
#[derive(Clone)]
pub struct Server(Arc<Mutex<Running>>);

struct Running(Child);

impl Running {
    fn end(&mut self) {
        // Gone already is as good.
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        self.end();
    }
}

impl Server {
    /// Starts it, handing `pass` on to the desk's shell, which knows by it that
    /// it asked for this. The assistant's unit puts the `domicile` it came
    /// with first on `PATH`.
    pub fn start(
        pass: Option<&str>,
    ) -> Result<(Server, Desk<BufReader<ChildStdout>, ChildStdin>), Failure> {
        let mut child = Command::new("domicile")
            .args(["mcp", "--ask-first"])
            .envs(pass.map(|pass| ("DOMICILE_AGENT_PASS", pass)))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .map_err(gone)?;
        let from = BufReader::new(child.stdout.take().expect("its stdout is piped"));
        let to = child.stdin.take().expect("its stdin is piped");
        let server = Server(Arc::new(Mutex::new(Running(child))));
        Desk::greet(from, to)
            .inspect_err(|_| server.end())
            .map(|desk| (server.clone(), desk))
    }

    /// Ends it, if it still runs.
    pub fn end(&self) {
        let mut child = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        child.end();
    }
}

fn gone(why: impl std::fmt::Display) -> Failure {
    Failure::Desk(why.to_string())
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;

    #[test]
    fn a_server_nobody_has_any_more_is_gone() {
        let child = Command::new("true").spawn().expect("it starts");
        let process = format!("/proc/{}", child.id());
        let server = Server(Arc::new(Mutex::new(Running(child))));
        let other = server.clone();
        drop(server);
        assert!(Path::new(&process).exists(), "its turn still has it");
        drop(other);
        assert!(!Path::new(&process).exists());
    }
}
