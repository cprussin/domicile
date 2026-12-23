//! A raw Wayland connection: it encodes any message, valid or not, which
//! `wayland-client` refuses to.

use std::io::ErrorKind;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd, RawFd};
use std::os::unix::net::UnixStream;
use std::path::Path;
use std::time::{Duration, Instant};

/// The most file descriptors one message carries: a dmabuf plane or a pool has
/// one, and nothing in the protocols has more than three.
const FDS: usize = 8;

/// Why a connection ended.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Ended {
    /// The compositor closed it, or the client did.
    Closed,
    /// The compositor read and wrote nothing for this long.
    Stuck,
}

/// A message from the compositor.
pub struct Said {
    pub object: u32,
    pub opcode: u16,
    pub body: Vec<u8>,
}

pub struct Wire {
    stream: UnixStream,
    unread: Vec<u8>,
    patience: Duration,
    /// The last file the compositor sent: a keymap, most often.
    pub given: Option<OwnedFd>,
}

/// Builds a message's arguments.
#[derive(Default)]
pub struct Body {
    pub bytes: Vec<u8>,
    pub fds: Vec<OwnedFd>,
}

impl Body {
    pub fn uint(&mut self, value: u32) -> &mut Self {
        self.bytes.extend(value.to_ne_bytes());
        self
    }

    pub fn int(&mut self, value: i32) -> &mut Self {
        self.bytes.extend(value.to_ne_bytes());
        self
    }

    /// A string, ended by the NUL the wire wants.
    pub fn string(&mut self, text: &[u8]) -> &mut Self {
        self.uint(text.len() as u32 + 1);
        self.bytes.extend(text);
        self.bytes.push(0);
        self.pad()
    }

    pub fn array(&mut self, bytes: &[u8]) -> &mut Self {
        self.uint(bytes.len() as u32);
        self.bytes.extend(bytes);
        self.pad()
    }

    fn pad(&mut self) -> &mut Self {
        self.bytes.resize(self.bytes.len().next_multiple_of(4), 0);
        self
    }
}

impl Wire {
    pub fn connect(socket: &Path, patience: Duration) -> std::io::Result<Wire> {
        let stream = UnixStream::connect(socket)?;
        stream.set_nonblocking(true)?;
        Ok(Wire {
            stream,
            unread: Vec::new(),
            patience,
            given: None,
        })
    }

    /// Say `opcode` to `object`.
    pub fn say(&mut self, object: u32, opcode: u16, body: &Body) -> Result<(), Ended> {
        let length = (body.bytes.len() as u32 + 8) << 16 | u32::from(opcode);
        let mut message = object.to_ne_bytes().to_vec();
        message.extend(length.to_ne_bytes());
        message.extend(&body.bytes);
        self.write(&message, &body.fds)
    }

    /// Write `bytes` as they are, with `fds` on the first of them.
    pub fn write(&mut self, bytes: &[u8], fds: &[OwnedFd]) -> Result<(), Ended> {
        let until = Instant::now() + self.patience;
        let mut fds: Vec<RawFd> = fds.iter().map(AsRawFd::as_raw_fd).collect();
        let mut left = bytes;
        while !left.is_empty() {
            match send(&self.stream, left, &fds) {
                Ok(sent) => {
                    left = &left[sent..];
                    fds.clear();
                }
                Err(err) if err.kind() == ErrorKind::WouldBlock => {
                    // The compositor stops reading from a client that does not.
                    self.read()?;
                    if Instant::now() > until {
                        return Err(Ended::Stuck);
                    }
                    std::thread::sleep(Duration::from_millis(1));
                }
                Err(err) if err.kind() == ErrorKind::Interrupted => {}
                Err(_) => return Err(Ended::Closed),
            }
        }
        Ok(())
    }

    /// Whole messages that have arrived.
    pub fn heard(&mut self) -> Result<Vec<Said>, Ended> {
        let closed = self.read();
        let mut said = Vec::new();
        let mut from = 0;
        while let Some(header) = self.unread.get(from..from + 8) {
            let word =
                |at: usize| u32::from_ne_bytes(header[at..at + 4].try_into().expect("four bytes"));
            let length = (word(4) >> 16) as usize;
            let Some(body) = self.unread.get(from + 8..from + length.max(8)) else {
                break;
            };
            said.push(Said {
                object: word(0),
                opcode: (word(4) & 0xffff) as u16,
                body: body.to_vec(),
            });
            from += length.max(8);
        }
        self.unread.drain(..from);
        if said.is_empty() {
            closed?;
        }
        Ok(said)
    }

    fn read(&mut self) -> Result<(), Ended> {
        let mut bytes = [0; 16384];
        loop {
            match receive(&self.stream, &mut bytes, &mut self.given) {
                Ok(0) => return Err(Ended::Closed),
                Ok(read) => self.unread.extend(&bytes[..read]),
                Err(err) if err.kind() == ErrorKind::WouldBlock => return Ok(()),
                // Said once when the compositor left requests unread. What it
                // wrote first, such as why, is still there to read.
                Err(err) if err.kind() == ErrorKind::ConnectionReset => {}
                Err(err) if err.kind() == ErrorKind::Interrupted => {}
                Err(_) => return Err(Ended::Closed),
            }
        }
    }
}

fn send(stream: &UnixStream, bytes: &[u8], fds: &[RawFd]) -> std::io::Result<usize> {
    let mut part = libc::iovec {
        iov_base: bytes.as_ptr().cast_mut().cast(),
        iov_len: bytes.len(),
    };
    let mut control = [0u64; 16];
    let size = size_of_val(fds) as u32;
    // SAFETY: every pointer is to a local that outlives the call, `control`
    // holds `FDS` descriptors and is aligned for `cmsghdr`.
    let sent = unsafe {
        assert!(fds.len() <= FDS);
        let mut message: libc::msghdr = std::mem::zeroed();
        message.msg_iov = &mut part;
        message.msg_iovlen = 1;
        if !fds.is_empty() {
            message.msg_control = control.as_mut_ptr().cast();
            message.msg_controllen = libc::CMSG_SPACE(size) as usize;
            let header = libc::CMSG_FIRSTHDR(&message);
            (*header).cmsg_level = libc::SOL_SOCKET;
            (*header).cmsg_type = libc::SCM_RIGHTS;
            (*header).cmsg_len = libc::CMSG_LEN(size) as usize;
            std::ptr::copy_nonoverlapping(fds.as_ptr(), libc::CMSG_DATA(header).cast(), fds.len());
        }
        libc::sendmsg(stream.as_raw_fd(), &message, libc::MSG_NOSIGNAL)
    };
    usize::try_from(sent).map_err(|_| std::io::Error::last_os_error())
}

/// Reads what is there, and keeps the last descriptor that comes with it.
fn receive(
    stream: &UnixStream,
    bytes: &mut [u8],
    given: &mut Option<OwnedFd>,
) -> std::io::Result<usize> {
    let mut part = libc::iovec {
        iov_base: bytes.as_mut_ptr().cast(),
        iov_len: bytes.len(),
    };
    let mut control = [0u64; 64];
    // SAFETY: every pointer is to a local that outlives the call. The kernel
    // made each descriptor in the control message for this process alone.
    let read = unsafe {
        let mut message: libc::msghdr = std::mem::zeroed();
        message.msg_iov = &mut part;
        message.msg_iovlen = 1;
        message.msg_control = control.as_mut_ptr().cast();
        message.msg_controllen = size_of_val(&control);
        let read = libc::recvmsg(stream.as_raw_fd(), &mut message, libc::MSG_CMSG_CLOEXEC);
        let mut header = libc::CMSG_FIRSTHDR(&message);
        while read >= 0 && !header.is_null() {
            let count = ((*header).cmsg_len - libc::CMSG_LEN(0) as usize) / size_of::<RawFd>();
            for at in 0..count {
                let fd = libc::CMSG_DATA(header)
                    .cast::<RawFd>()
                    .add(at)
                    .read_unaligned();
                *given = Some(OwnedFd::from_raw_fd(fd));
            }
            header = libc::CMSG_NXTHDR(&message, header);
        }
        read
    };
    usize::try_from(read).map_err(|_| std::io::Error::last_os_error())
}
