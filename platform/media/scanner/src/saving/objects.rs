//! A PDF's objects, written one after another, and locked if it has a
//! password.

use std::fmt::Write as _;
use std::io::{Error, Write};

use super::lock::{Chance, Lock, PERMISSIONS};

/// A PDF being written.
pub struct Objects<W> {
    output: W,
    written: u64,
    /// Where each object starts, from the first.
    starts: Vec<u64>,
    lock: Option<Lock>,
}

/// An object's number.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Id(usize);

/// As a PDF refers to an object.
impl std::fmt::Display for Id {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} 0 R", self.0)
    }
}

impl<W: Write> Objects<W> {
    /// Starts a PDF that asks for `password`, unless it is empty.
    pub fn new(output: W, password: &str) -> std::io::Result<Self> {
        let lock = if password.is_empty() {
            None
        } else {
            let chance = Chance {
                key: random()?,
                salts: [random()?, random()?, random()?, random()?],
                padding: random()?,
            };
            Some(Lock::new(password, &chance))
        };
        let mut objects = Self {
            output,
            written: 0,
            starts: Vec::new(),
            lock,
        };
        // AES-256 came with PDF 2.0. The second line says it is not text.
        objects.write(if objects.lock.is_some() {
            b"%PDF-2.0\n%\xe2\xe3\xcf\xd3\n"
        } else {
            b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n"
        })?;
        Ok(objects)
    }

    /// A number for an object written later.
    pub fn reserve(&mut self) -> Id {
        self.starts.push(0);
        Id(self.starts.len())
    }

    pub fn put(&mut self, id: Id, object: &str) -> std::io::Result<()> {
        self.starts[id.0 - 1] = self.written;
        self.write(format!("{} 0 obj\n{object}\nendobj\n", id.0).as_bytes())
    }

    pub fn add(&mut self, object: &str) -> std::io::Result<Id> {
        let id = self.reserve();
        self.put(id, object)?;
        Ok(id)
    }

    /// Adds a stream. `entries` go in its dictionary.
    pub fn add_stream(&mut self, entries: &str, bytes: &[u8]) -> std::io::Result<Id> {
        let id = self.reserve();
        self.starts[id.0 - 1] = self.written;
        let locked = match &self.lock {
            Some(lock) => Some(lock.locked(bytes, random()?)),
            None => None,
        };
        let bytes = locked.as_deref().unwrap_or(bytes);
        let length = bytes.len();
        self.write(format!("{} 0 obj\n<<{entries}/Length {length}>>\nstream\n", id.0).as_bytes())?;
        self.write(bytes)?;
        self.write(b"\nendstream\nendobj\n")?;
        Ok(id)
    }

    /// `text` as a string object.
    pub fn text(&self, text: &str) -> std::io::Result<String> {
        let mut bytes = vec![0xfe, 0xff];
        bytes.extend(text.encode_utf16().flat_map(u16::to_be_bytes));
        self.string(&bytes)
    }

    /// `name`, which is ASCII, as a string object.
    pub fn ascii(&self, name: &str) -> std::io::Result<String> {
        self.string(name.as_bytes())
    }

    fn string(&self, bytes: &[u8]) -> std::io::Result<String> {
        Ok(match &self.lock {
            Some(lock) => hex(&lock.locked(bytes, random()?)),
            None => hex(bytes),
        })
    }

    /// Writes where everything is, which ends the PDF.
    pub fn finish(mut self, catalog: Id, information: Id) -> std::io::Result<()> {
        let locked = match &self.lock {
            Some(lock) => {
                let entries = format!(
                    "<</Filter/Standard/V 5/R 6/Length 256/P {PERMISSIONS}/U {}/UE {}/O {}/OE {}\
                     /Perms {}/CF<</StdCF<</AuthEvent/DocOpen/CFM/AESV3/Length 32>>>>\
                     /StmF/StdCF/StrF/StdCF>>",
                    hex(&lock.user),
                    hex(&lock.user_key),
                    hex(&lock.owner),
                    hex(&lock.owner_key),
                    hex(&lock.permissions),
                );
                Some(self.add(&entries)?)
            }
            None => None,
        };
        let table = self.written;
        let count = self.starts.len() + 1;
        let mut end = format!("xref\n0 {count}\n0000000000 65535 f \n");
        for start in &self.starts {
            writeln!(end, "{start:010} 00000 n ").expect("a String takes it");
        }
        write!(
            end,
            "trailer\n<</Size {count}/Root {catalog}/Info {information}"
        )
        .expect("a String takes it");
        if let Some(locked) = locked {
            write!(end, "/Encrypt {locked}").expect("a String takes it");
        }
        let name = hex(&random::<16>()?);
        write!(end, "/ID[{name}{name}]>>\nstartxref\n{table}\n%%EOF\n").expect("a String takes it");
        self.write(end.as_bytes())?;
        self.output.flush()
    }

    fn write(&mut self, bytes: &[u8]) -> std::io::Result<()> {
        self.written += bytes.len() as u64;
        self.output.write_all(bytes)
    }
}

pub fn hex(bytes: &[u8]) -> String {
    let mut hex = String::with_capacity(bytes.len() * 2 + 2);
    hex.push('<');
    for byte in bytes {
        write!(hex, "{byte:02x}").expect("a String takes it");
    }
    hex.push('>');
    hex
}

fn random<const COUNT: usize>() -> std::io::Result<[u8; COUNT]> {
    let mut bytes = [0; COUNT];
    getrandom::fill(&mut bytes).map_err(Error::other)?;
    Ok(bytes)
}
