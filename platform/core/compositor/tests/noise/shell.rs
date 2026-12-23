//! A shell that says anything the protocol has a word for.

use std::io::{BufRead, BufReader, Write};
use std::os::unix::net::UnixStream;
use std::path::Path;
use std::sync::mpsc::{channel, Receiver};

use serde_json::{json, Value};
use test_noise::{Lines, Random};

/// What would run a program or change the machine the test runs on.
const LEFT_OUT: [&str; 6] = [
    "spawn",
    "exec",
    "write_file",
    "create_dir",
    "app_hello",
    "hello",
];

/// The most names of the desktop's a shell remembers.
const REMEMBERED: usize = 200;

pub struct Shell {
    random: Random,
    lines: Lines,
    says: Vec<Value>,
    asks: Vec<Value>,
    socket: UnixStream,
    heard: Receiver<String>,
    learned: usize,
    /// The numbers the desktop last named things by.
    numbered: Vec<u64>,
}

impl Shell {
    pub fn connected(socket: &Path, seed: u64) -> std::io::Result<Shell> {
        let lines = Lines::of(
            include_str!("../../../protocol/wire/protocol.schema.json"),
            [],
            4,
        );
        let kept = |name: &str, tag: &str| -> Vec<Value> {
            lines
                .choices(name)
                .iter()
                .filter(|shape| {
                    let said = shape["properties"][tag]["const"].as_str();
                    said.is_some_and(|said| !LEFT_OUT.contains(&said))
                })
                .cloned()
                .collect()
        };
        let mut socket = UnixStream::connect(socket)?;
        let hello = json!({
            "type": "hello",
            "protocol_version": domicile_protocol::PROTOCOL_VERSION,
            "checked": false,
        });
        writeln!(socket, "{hello}")?;
        let reader = BufReader::new(socket.try_clone()?);
        let (told, heard) = channel();
        std::thread::spawn(move || {
            for line in reader.lines() {
                match line {
                    Ok(line) => {
                        let _ = told.send(line);
                    }
                    Err(_) => return,
                }
            }
        });
        Ok(Shell {
            // A locked desk does nothing else, so most runs never lock.
            says: kept("ChromeMessage", "type")
                .into_iter()
                .filter(|shape| {
                    seed.is_multiple_of(5) || shape["properties"]["type"]["const"] != "lock"
                })
                .collect(),
            asks: kept("SystemRequest", "call"),
            random: Random::seeded(seed),
            lines,
            socket,
            heard,
            learned: 0,
            numbered: vec![0],
        })
    }

    /// Send `count` messages.
    pub fn say(&mut self, count: usize) -> std::io::Result<()> {
        for _ in 0..count {
            self.listen();
            let line = self.line();
            writeln!(self.socket, "{line}")?;
        }
        Ok(())
    }

    fn line(&mut self) -> String {
        if self.random.chance(25) {
            let ask = &self.asks[self.random.below(self.asks.len())];
            let request = self.lines.value_of(&mut self.random, ask);
            let id = self.random.below(1000);
            return json!({ "type": "system_request", "id": id, "request": request }).to_string();
        }
        if self.random.chance(1) {
            let passphrase = crate::running::THE_PASSPHRASE;
            return json!({ "type": "unlock", "passphrase": passphrase }).to_string();
        }
        let shape = &self.says[self.random.below(self.says.len())];
        let mut said = self.lines.value_of(&mut self.random, shape);
        if self.random.chance(70) && said["id"].is_number() {
            said["id"] = json!(self.numbered[self.random.below(self.numbered.len())]);
        }
        let mut line = said.to_string();
        if self.random.chance(1) {
            let cut = self.random.below(line.len());
            if line.is_char_boundary(cut) {
                line.truncate(cut);
            }
        }
        line
    }

    /// Learn the names in what the desktop said, so some of what this says is
    /// about something there.
    fn listen(&mut self) {
        while let Ok(line) = self.heard.try_recv() {
            if let Ok(said) = serde_json::from_str::<Value>(&line) {
                self.learn(&said);
            }
        }
    }

    fn learn(&mut self, said: &Value) {
        match said {
            Value::String(name) if name.len() < 80 && self.learned < REMEMBERED => {
                self.learned += 1;
                self.lines.learn(name.clone());
            }
            Value::Array(each) => each.iter().for_each(|each| self.learn(each)),
            Value::Object(fields) => {
                if let Some(id) = fields.get("id").and_then(Value::as_u64) {
                    self.numbered.push(id);
                    if self.numbered.len() > 20 {
                        self.numbered.remove(0);
                    }
                }
                fields.values().for_each(|each| self.learn(each));
            }
            _ => {}
        }
    }
}
