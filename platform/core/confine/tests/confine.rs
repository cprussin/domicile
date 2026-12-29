//! What a program `domicile-confine` runs can reach.
//!
//! Most run this test binary again, confined, as the one test `probe`, which
//! tries what `PROBE` names and prints how it went.

use std::ffi::{CString, OsStr};
use std::fs;
use std::io::{self, Read, Write};
use std::net::{TcpListener, TcpStream, UdpSocket};
use std::os::fd::AsRawFd;
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{MetadataExt, PermissionsExt};
use std::os::unix::net::{UnixDatagram, UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};

use tempfile::{tempdir, TempDir};

const CONFINE: &str = env!("CARGO_BIN_EXE_domicile-confine");

/// A directory the confined program is given nothing in, holding `secret`,
/// and one it is.
struct Fixture {
    home: TempDir,
    given: TempDir,
}

impl Fixture {
    fn new() -> Self {
        let home = tempdir().unwrap();
        fs::write(home.path().join("secret"), "hidden").unwrap();
        let given = tempdir().unwrap();
        fs::write(given.path().join("source"), "shown").unwrap();
        Self { home, given }
    }

    fn secret(&self) -> PathBuf {
        self.home.path().join("secret")
    }

    fn given(&self, name: &str) -> PathBuf {
        self.given.path().join(name)
    }
}

/// Tries `what` on `path`, confined by `options`, and returns its result as
/// `probe` prints it.
fn tried(options: &[&str], what: &str, path: impl AsRef<Path>) -> String {
    let own = std::env::current_exe().unwrap();
    let output = Command::new(CONFINE)
        .args(options)
        .arg("--read")
        .arg(&own)
        .arg("--")
        .arg(&own)
        .args(["--exact", "probe", "--nocapture", "--ignored"])
        .env("PROBE", what)
        .env("PROBE_PATH", path.as_ref())
        .output()
        .unwrap();
    said(&output)
        .lines()
        .find_map(|line| {
            line.split_once("probe: ")
                .map(|(_, result)| result.to_string())
        })
        .unwrap_or_else(|| panic!("the probe said nothing: {output:?}"))
}

fn said(output: &Output) -> String {
    String::from_utf8_lossy(&output.stdout).into_owned()
}

/// The confined half of [`tried`].
#[test]
#[ignore = "run by the other tests, confined"]
fn probe() {
    let what = std::env::var("PROBE").unwrap();
    let path = PathBuf::from(std::env::var_os("PROBE_PATH").unwrap());
    let result = attempt(&what, &path);
    let result = match result {
        Ok(found) => format!("ok {found}"),
        Err(why) => format!("{:?}", why.raw_os_error().map(name_of).unwrap()),
    };
    println!("\nprobe: {result}");
}

fn name_of(errno: i32) -> &'static str {
    match errno {
        libc::EACCES => "EACCES",
        libc::ENOSYS => "ENOSYS",
        libc::EOPNOTSUPP => "EOPNOTSUPP",
        libc::EPERM => "EPERM",
        _ => panic!("{}", io::Error::from_raw_os_error(errno)),
    }
}

fn attempt(what: &str, path: &Path) -> io::Result<String> {
    let done = |()| String::new();
    match what {
        "read" => fs::read_to_string(path),
        "list" => fs::read_dir(path).map(|_| String::new()),
        "write" => fs::write(path, "changed").map(done),
        "remove" => fs::remove_file(path).map(done),
        "symlink" => std::os::unix::fs::symlink("/etc", path).map(done),
        "mode" => fs::set_permissions(path, fs::Permissions::from_mode(0o600)).map(done),
        "own mode" => fs::File::open(path)?
            .set_permissions(fs::Permissions::from_mode(0o600))
            .map(done),
        "times" => {
            let path = CString::new(path.to_str().unwrap()).unwrap();
            // SAFETY: a C string and a null time, which is now.
            checked(unsafe { libc::utimensat(libc::AT_FDCWD, path.as_ptr(), std::ptr::null(), 0) })
        }
        "own times" => fs::File::create(path)?
            .set_modified(std::time::UNIX_EPOCH)
            .map(done),
        "empty" => {
            let path = CString::new(path.to_str().unwrap()).unwrap();
            // SAFETY: a C string and flags.
            checked(unsafe { libc::open(path.as_ptr(), libc::O_RDONLY | libc::O_TRUNC) })
        }
        "neither" | "neither, empty" => {
            let name = CString::new(path.to_str().unwrap()).unwrap();
            let empty = if what == "neither" { 0 } else { libc::O_TRUNC };
            // SAFETY: a C string and flags.
            checked(unsafe { libc::open(name.as_ptr(), libc::O_ACCMODE | empty) })
        }
        "flags" | "read flags" => {
            const SET_FLAGS: libc::Ioctl = 0x4008_6602;
            const GET_FLAGS: libc::Ioctl = 0x8008_6601;
            let file = fs::File::open(path)?;
            let request = if what == "flags" {
                SET_FLAGS
            } else {
                GET_FLAGS
            };
            let mut flags: libc::c_long = 0;
            // SAFETY: `flags` outlives the call.
            checked(unsafe { libc::ioctl(file.as_raw_fd(), request, &raw mut flags) })
                .map(|_| String::new())
        }
        "subvolume" => {
            const SNAPSHOT: libc::Ioctl = 0x5000_9417;
            let file = fs::File::open(path)?;
            // SAFETY: a null argument is refused after the call is.
            checked(unsafe { libc::ioctl(file.as_raw_fd(), SNAPSHOT, std::ptr::null::<u8>()) })
        }
        "watch" => {
            let name = CString::new(path.to_str().unwrap()).unwrap();
            // SAFETY: a C string and flags.
            checked(unsafe {
                libc::inotify_add_watch(libc::inotify_init(), name.as_ptr(), libc::IN_OPEN)
            })
        }
        "attributes" => {
            let name = CString::new(path.to_str().unwrap()).unwrap();
            // SAFETY: a C string, and no room to write to.
            checked(unsafe { libc::listxattr(name.as_ptr(), std::ptr::null_mut(), 0) as i32 })
        }
        "unix" => UnixStream::connect(path).map(|_| String::new()),
        "listen" => UnixListener::bind(path).map(|_| String::new()),
        "datagram" => UnixDatagram::unbound().map(|_| String::new()),
        "datagram pair" => UnixDatagram::pair().map(|_| String::new()),
        "pair" => {
            let (mut one, mut other) = UnixStream::pair()?;
            one.write_all(b"through")?;
            drop(one);
            let mut heard = String::new();
            other.read_to_string(&mut heard)?;
            Ok(heard)
        }
        "tcp" => TcpStream::connect(path.to_str().unwrap()).map(|_| String::new()),
        "udp" => UdpSocket::bind("127.0.0.1:0").map(|_| String::new()),
        // SAFETY: a null argument is refused after the call is.
        "io_uring" => checked(unsafe {
            libc::syscall(libc::SYS_io_uring_setup, 1, std::ptr::null::<u8>()) as i32
        }),
        "keyring" => checked(unsafe {
            // SAFETY: integers only.
            libc::syscall(libc::SYS_keyctl, 0, -4, 0) as i32
        }),
        "type" => {
            let terminal = fs::File::open("/dev/null")?;
            let key = b'x';
            // SAFETY: `key` outlives the call.
            checked(unsafe { libc::ioctl(terminal.as_raw_fd(), libc::TIOCSTI, &raw const key) })
        }
        "limit" => {
            let pid = path.to_str().unwrap().parse().unwrap();
            let second = libc::rlimit {
                rlim_cur: 1,
                rlim_max: 1,
            };
            // SAFETY: `second` outlives the call.
            checked(unsafe {
                libc::prlimit(
                    pid,
                    libc::RLIMIT_CPU,
                    &raw const second,
                    std::ptr::null_mut(),
                )
            })
        }
        "priority" => {
            let pid = path.to_str().unwrap().parse().unwrap();
            // SAFETY: integers only.
            checked(unsafe { libc::setpriority(libc::PRIO_PROCESS, pid, 5) })
        }
        "namespace" => {
            // SAFETY: integers only.
            checked(unsafe { libc::unshare(libc::CLONE_NEWUSER) })
        }
        "namespaced" => {
            // SAFETY: null pointers keep this process's own stack, and the
            // child only exits.
            let child = unsafe {
                libc::syscall(
                    libc::SYS_clone,
                    libc::CLONE_NEWUSER | libc::SIGCHLD,
                    0,
                    0,
                    0,
                    0,
                )
            };
            if child == 0 {
                // SAFETY: ends the child at once.
                unsafe { libc::_exit(0) }
            }
            checked(child.try_into().unwrap())
        }
        "signal" => {
            let pid = path.to_str().unwrap().parse().unwrap();
            // SAFETY: integers only. Signal 0 sends nothing.
            checked(unsafe { libc::kill(pid, 0) })
        }
        _ => panic!("nothing to try called {what}"),
    }
}

fn checked(result: i32) -> io::Result<String> {
    if result < 0 {
        Err(io::Error::last_os_error())
    } else {
        Ok(String::new())
    }
}

#[test]
fn files_it_was_not_given_stay_closed() {
    let fixture = Fixture::new();
    assert_eq!(tried(&[], "read", fixture.secret()), "\"EACCES\"");
    assert_eq!(tried(&[], "write", fixture.secret()), "\"EACCES\"");
    assert_eq!(tried(&[], "remove", fixture.secret()), "\"EACCES\"");
    assert_eq!(tried(&[], "empty", fixture.secret()), "\"EACCES\"");
    assert_eq!(tried(&[], "list", fixture.home.path()), "\"EACCES\"");
    assert_eq!(tried(&[], "mode", fixture.secret()), "\"EPERM\"");
    assert_eq!(tried(&[], "times", fixture.secret()), "\"EPERM\"");
    assert_eq!(fs::read_to_string(fixture.secret()).unwrap(), "hidden");
}

#[test]
fn what_it_may_read_it_may_not_change() {
    let fixture = Fixture::new();
    let given = fixture.given.path().to_str().unwrap();
    let read = ["--read", given];
    assert_eq!(tried(&read, "read", fixture.given("source")), "ok shown");
    assert_eq!(tried(&read, "list", given), "ok ");
    assert_eq!(tried(&read, "write", fixture.given("source")), "\"EACCES\"");
    assert_eq!(tried(&read, "empty", fixture.given("source")), "\"EACCES\"");
    assert_eq!(tried(&read, "write", fixture.given("new")), "\"EACCES\"");
    assert_eq!(
        tried(&read, "remove", fixture.given("source")),
        "\"EACCES\""
    );
    assert_eq!(
        fs::read_to_string(fixture.given("source")).unwrap(),
        "shown"
    );
}

#[test]
fn one_file_given_opens_that_file_alone() {
    let fixture = Fixture::new();
    fs::write(fixture.given("other"), "beside").unwrap();
    let link = fixture.home.path().join("link");
    std::os::unix::fs::symlink(fixture.given("source"), &link).unwrap();
    let read = ["--read", link.to_str().unwrap()];
    assert_eq!(tried(&read, "read", fixture.given("source")), "ok shown");
    assert_eq!(tried(&read, "read", fixture.given("other")), "\"EACCES\"");
}

#[test]
fn it_writes_where_it_may_and_links_out_only_when_asked() {
    let fixture = Fixture::new();
    let given = fixture.given.path().to_str().unwrap();
    let write = ["--write", given];
    assert_eq!(tried(&write, "write", fixture.given("made")), "ok ");
    assert_eq!(
        fs::read_to_string(fixture.given("made")).unwrap(),
        "changed"
    );
    assert_eq!(tried(&write, "remove", fixture.given("made")), "ok ");
    assert_eq!(
        tried(&write, "symlink", fixture.given("link")),
        "\"EACCES\""
    );
    let linking = ["--installs", "--write", given];
    assert_eq!(tried(&linking, "symlink", fixture.given("link")), "ok ");
}

#[test]
fn an_open_file_keeps_its_mode_and_times_unless_installing() {
    let fixture = Fixture::new();
    let given = fixture.given.path().to_str().unwrap();
    let made = fixture.given("made");
    let write = ["--write", given];
    assert_eq!(tried(&write, "own times", &made), "\"EPERM\"");
    assert_eq!(tried(&write, "own mode", &made), "\"EPERM\"");
    let installing = ["--installs", "--write", given];
    assert_eq!(tried(&installing, "own mode", &made), "ok ");
    assert_eq!(tried(&installing, "own times", &made), "ok ");
    assert_eq!(fs::metadata(&made).unwrap().mtime(), 0);
}

#[test]
fn no_socket_opens_unless_asked() {
    let fixture = Fixture::new();
    let bus = fixture.given("bus");
    let _served = UnixListener::bind(&bus).unwrap();
    let tcp = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = tcp.local_addr().unwrap().to_string();
    let given = fixture.given.path().to_str().unwrap();
    let write = ["--write", given];
    for (what, target) in [
        ("unix", bus.to_str().unwrap()),
        ("listen", fixture.given("own").to_str().unwrap()),
        ("datagram", ""),
        ("datagram pair", ""),
        ("tcp", &address),
        ("udp", ""),
    ] {
        assert_eq!(tried(&write, what, target), "\"EACCES\"", "{what}");
    }
    assert_eq!(tried(&write, "pair", ""), "ok through");
}

#[test]
fn the_internet_leaves_the_users_own_sockets_closed() {
    let fixture = Fixture::new();
    let bus = fixture.given("bus");
    let _served = UnixListener::bind(&bus).unwrap();
    let tcp = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = tcp.local_addr().unwrap().to_string();
    let given = fixture.given.path().to_str().unwrap();
    let internet = ["--internet", "--write", given];
    assert_eq!(tried(&internet, "tcp", &address), "ok ");
    assert_eq!(tried(&internet, "udp", ""), "ok ");
    assert_eq!(tried(&internet, "unix", &bus), "\"EACCES\"");
    assert_eq!(tried(&internet, "datagram", ""), "\"EACCES\"");
}

#[test]
fn a_listener_connects_to_nothing() {
    let fixture = Fixture::new();
    let bus = fixture.given("bus");
    let _served = UnixListener::bind(&bus).unwrap();
    let given = fixture.given.path().to_str().unwrap();
    let listen = ["--listen", "--write", given];
    assert_eq!(tried(&listen, "listen", fixture.given("own")), "ok ");
    assert_eq!(tried(&listen, "unix", &bus), "\"EACCES\"");
    assert_eq!(tried(&listen, "datagram", ""), "\"EACCES\"");
    assert_eq!(tried(&listen, "udp", ""), "\"EACCES\"");
}

#[test]
fn ways_around_the_limits_are_closed() {
    assert_eq!(tried(&[], "io_uring", ""), "\"ENOSYS\"");
    assert_eq!(tried(&[], "keyring", ""), "\"EPERM\"");
    assert_eq!(tried(&[], "type", ""), "\"EPERM\"");
    assert_eq!(tried(&[], "namespace", ""), "\"EPERM\"");
    assert_eq!(tried(&[], "namespaced", ""), "\"EPERM\"");
}

/// The Landlock version this kernel has.
fn landlock() -> libc::c_long {
    const VERSION: libc::c_uint = 1;
    // SAFETY: asking for the version reads no attributes.
    unsafe {
        libc::syscall(
            libc::SYS_landlock_create_ruleset,
            std::ptr::null::<u8>(),
            0_usize,
            VERSION,
        )
    }
}

/// Another process of the user's, which holds its own variables.
#[test]
fn the_users_other_programs_are_out_of_reach() {
    let mut other = Command::new("sleep")
        .arg("60")
        .env("TOKEN", "hidden")
        .spawn()
        .unwrap();
    let pid = other.id().to_string();
    let variables = format!("/proc/{pid}/environ");
    assert!(fs::read_to_string(&variables).is_ok());
    let read = tried(&[], "read", &variables);
    let limited = tried(&[], "limit", &pid);
    let slowed = tried(&[], "priority", &pid);
    let signaled = tried(&[], "signal", &pid);
    other.kill().unwrap();
    other.wait().unwrap();
    assert_eq!(read, "\"EACCES\"");
    assert_eq!(limited, "\"EPERM\"");
    assert_eq!(slowed, "\"EPERM\"");
    assert_eq!(tried(&[], "priority", "0"), "ok ");
    // Before Landlock 6 (Linux 6.12), signals reach every process.
    let expected = if landlock() < 6 { "ok " } else { "\"EPERM\"" };
    assert_eq!(signaled, expected);
}

/// The fourth access mode, which Landlock takes for no access at all.
#[test]
fn a_file_it_was_not_given_does_not_open_to_neither_read_nor_write() {
    let fixture = Fixture::new();
    for options in [&[][..], &["--installs"]] {
        assert_eq!(tried(options, "neither", fixture.secret()), "\"EACCES\"");
        assert_eq!(
            tried(options, "neither, empty", fixture.secret()),
            "\"EACCES\""
        );
    }
    assert_eq!(fs::read_to_string(fixture.secret()).unwrap(), "hidden");
}

#[test]
fn a_file_it_may_read_keeps_its_attributes() {
    let fixture = Fixture::new();
    let source = fixture.given("source");
    let options = ["--installs", "--read", source.to_str().unwrap()];
    assert_eq!(tried(&options, "flags", &source), "\"EPERM\"");
    assert_eq!(tried(&options, "subvolume", &source), "\"EPERM\"");
    assert!(!tried(&options, "read flags", &source).contains("EPERM"));
}

#[test]
fn it_learns_nothing_of_files_it_was_not_given_by_other_calls() {
    let fixture = Fixture::new();
    let home = fixture.home.path();
    assert_eq!(tried(&[], "watch", home), "\"EPERM\"");
    assert_eq!(tried(&["--internet"], "watch", home), "\"EPERM\"");
    assert_eq!(tried(&[], "attributes", fixture.secret()), "\"EOPNOTSUPP\"");
    assert_eq!(tried(&[], "list", "/sys/fs/cgroup"), "\"EACCES\"");
}

#[test]
fn a_program_with_no_room_for_a_file_is_told_so() {
    let output = Command::new(CONFINE)
        .args(["--", "/bin/sh", "-c"])
        .arg("ulimit -n 10; exec 3<&0 4<&0 5<&0 6<&0 7<&0 8<&0 9<&0; read -r _ < /proc/self/maps; echo then")
        .stderr(Stdio::piped())
        .output()
        .unwrap();
    assert_eq!(output.status.code().map(|code| code == 126), Some(false));
    assert!(!String::from_utf8(output.stderr)
        .unwrap()
        .contains("domicile-confine"));
}

/// Its output would otherwise stay open, and what reads it would wait.
#[test]
fn what_a_program_leaves_running_ends_with_it() {
    let started = std::time::Instant::now();
    let output = Command::new(CONFINE)
        .args([
            "--",
            "/bin/sh",
            "-c",
            "(sleep 30 & sleep 30) & setsid sleep 30 & echo done",
        ])
        .output()
        .unwrap();
    assert_eq!(said(&output), "done\n");
    assert!(output.status.success());
    assert!(started.elapsed() < std::time::Duration::from_secs(10));
}

#[test]
fn a_program_that_will_not_stop_is_ended() {
    let mut confined = Command::new(CONFINE)
        .args([
            "--",
            "/bin/sh",
            "-c",
            "trap '' TERM; echo up; while :; do sleep 0.05; done",
        ])
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut up = [0; 3];
    confined
        .stdout
        .as_mut()
        .unwrap()
        .read_exact(&mut up)
        .unwrap();
    // SAFETY: integers only, for a child not waited for yet.
    checked(unsafe { libc::kill(confined.id().cast_signed(), libc::SIGTERM) }).unwrap();
    assert_eq!(confined.wait().unwrap().code(), Some(128 + libc::SIGKILL));
}

/// Runs `script` confined, sends SIGTERM to its whole group once it says `up`,
/// and returns what else it said.
fn asked_as_a_group(script: &str) -> String {
    use std::os::unix::process::CommandExt as _;
    // As from a program that asks for it, so not the first of the group.
    let mut asking = Command::new("/bin/sh")
        .args(["-c", "trap : TERM; \"$@\" & wait; wait", "sh", CONFINE])
        .args(["--", "/bin/sh", "-c", script])
        .process_group(0)
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut stdout = asking.stdout.take().unwrap();
    let mut up = [0; 3];
    stdout.read_exact(&mut up).unwrap();
    // SAFETY: integers only, for the group of a child not waited for yet.
    checked(unsafe { libc::kill(-asking.id().cast_signed(), libc::SIGTERM) }).unwrap();
    let mut rest = String::new();
    stdout.read_to_string(&mut rest).unwrap();
    asking.wait().unwrap();
    rest
}

#[test]
fn a_signal_to_the_group_comes_once_to_each_program() {
    let once = "trap 'echo asked' TERM; echo up; for _ in 1 2 3 4 5 6; do sleep 0.05; done";
    assert_eq!(asked_as_a_group(once), "asked\n");
    let started =
        "/bin/sh -c \"trap 'echo asked; exit' TERM; echo up; while :; do sleep 0.05; done\"; true";
    assert_eq!(asked_as_a_group(started), "asked\n");
}

/// A script may wait for a process it does not own to be gone.
#[test]
fn a_process_left_behind_is_let_go_of_once_it_ends() {
    let output = Command::new(CONFINE)
        .args(["--", "/bin/sh", "-c"])
        .arg(
            "gone=$(/bin/sh -c 'sleep 0.1 >&2 & echo $!'); \
             for _ in 1 2 3 4 5 6 7 8 9 10; do \
               kill -0 \"$gone\" 2>&- || { echo gone; exit; }; sleep 0.1; done",
        )
        .output()
        .unwrap();
    assert_eq!(said(&output), "gone\n");
}

#[test]
fn many_processes_left_behind_end_at_once() {
    let started = std::time::Instant::now();
    let status = Command::new(CONFINE)
        .args(["--", "/bin/sh", "-c"])
        .arg("i=0; while [ $i -lt 300 ]; do (sleep 30 &); i=$((i + 1)); done")
        .status()
        .unwrap();
    assert!(status.success());
    assert!(started.elapsed() < std::time::Duration::from_secs(10));
}

#[test]
fn a_program_that_takes_a_hangup_goes_on() {
    let mut confined = Command::new(CONFINE)
        .args([
            "--",
            "/bin/sh",
            "-c",
            "trap '' HUP; echo up; sleep 5.5; echo still",
        ])
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut stdout = confined.stdout.take().unwrap();
    let mut up = [0; 3];
    stdout.read_exact(&mut up).unwrap();
    // SAFETY: integers only, for a child not waited for yet.
    checked(unsafe { libc::kill(confined.id().cast_signed(), libc::SIGHUP) }).unwrap();
    let mut rest = String::new();
    stdout.read_to_string(&mut rest).unwrap();
    assert_eq!(rest, "still\n");
    assert!(confined.wait().unwrap().success());
}

/// Whether process `pid` is there. Ends it if so.
fn ends(pid: &str) -> bool {
    // SAFETY: integers only, for a process a test started.
    checked(unsafe { libc::kill(pid.parse().unwrap(), libc::SIGKILL) }).is_ok()
}

/// So does what such a program leaves behind.
#[test]
fn programs_the_caller_already_had_running_go_on() {
    let before = "sleep 30 >&- 2>&- & echo $!; \
                  (sleep 0.2; sleep 30 >&- 2>&- & echo $!) & \
                  exec \"$@\"";
    let output = Command::new("/bin/sh")
        .args(["-c", before, "sh", CONFINE])
        .args(["--", "/bin/sleep", "0.6"])
        .output()
        .unwrap();
    assert!(output.status.success(), "{output:?}");
    let going: Vec<_> = said(&output).lines().map(ends).collect();
    assert_eq!(going, [true, true]);
}

/// The name is any bytes the program likes.
#[test]
fn a_process_left_behind_ends_whatever_its_name() {
    let named = tempdir().unwrap();
    let shell = named.path().join(OsStr::from_bytes(b"\xff"));
    std::os::unix::fs::symlink("/bin/sh", &shell).unwrap();
    let output = Command::new(CONFINE)
        .arg("--read")
        .arg(named.path())
        .args(["--", "/bin/sh", "-c"])
        .arg("\"$1\" -c 'while :; do sleep 1; done' >&- 2>&- & echo $!; sleep 0.2")
        .arg("sh")
        .arg(&shell)
        .output()
        .unwrap();
    assert!(output.status.success(), "{output:?}");
    assert!(!ends(said(&output).trim()));
}

#[test]
fn a_queued_signal_reaches_the_program() {
    let mut confined = Command::new(CONFINE)
        .args(["--", "/bin/sh", "-c"])
        .arg("trap 'echo asked; exit' TERM; echo up; for _ in 1 2 3 4 5 6 7 8 9 10; do sleep 0.1; done")
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut stdout = confined.stdout.take().unwrap();
    let mut up = [0; 3];
    stdout.read_exact(&mut up).unwrap();
    let nothing = libc::sigval {
        sival_ptr: std::ptr::null_mut(),
    };
    // SAFETY: the null pointer goes to a program that doesn't read it.
    checked(unsafe { libc::sigqueue(confined.id().cast_signed(), libc::SIGTERM, nothing) })
        .unwrap();
    let mut rest = String::new();
    stdout.read_to_string(&mut rest).unwrap();
    assert_eq!(rest, "asked\n");
    confined.wait().unwrap();
}

/// A shell that catches the signal ends as one that did not.
#[test]
fn what_a_stopped_program_started_has_time_to_stop() {
    let started = "/bin/sh -c \"trap 'sleep 0.5; echo stopped; exit' TERM; echo up; \
                   while :; do sleep 0.05; done\" & \
                   trap 'exit 143' TERM; wait";
    assert_eq!(asked_as_a_group(started), "stopped\n");
}

/// As a caller that never waits for its children leaves it.
#[test]
fn it_runs_where_a_childs_end_is_ignored() {
    let status = Command::new("/bin/sh")
        .args([
            "-c",
            "trap '' CHLD; exec \"$@\"",
            "sh",
            CONFINE,
            "--",
            "/bin/true",
        ])
        .status()
        .unwrap();
    assert!(status.success());
}

#[test]
fn a_descriptor_left_open_does_not_reach_the_program() {
    let fixture = Fixture::new();
    let open = fs::File::open(fixture.secret()).unwrap();
    // SAFETY: a descriptor this holds.
    let inherited = unsafe { libc::dup(open.as_raw_fd()) };
    let output = Command::new(CONFINE)
        .args(["--", "/bin/sh", "-c"])
        .arg(format!("cat <&{inherited}"))
        .output()
        .unwrap();
    assert_eq!(said(&output), "");
    assert!(!output.status.success());
}

#[test]
fn a_program_it_starts_is_confined_too() {
    let fixture = Fixture::new();
    let output = Command::new(CONFINE)
        .args([
            "--",
            "/bin/sh",
            "-c",
            "/bin/sh -c 'cat \"$SECRET\"'; echo then",
        ])
        .env("SECRET", fixture.secret())
        .output()
        .unwrap();
    assert_eq!(said(&output), "then\n");
}

/// Dart, which compiles Sass, and Bun read it as they start.
#[test]
fn a_program_it_starts_reads_its_own_memory_map_and_nothing_else_of_its_own() {
    let output = Command::new(CONFINE)
        .args([
            "--",
            "/bin/sh",
            "-c",
            "head -c1 /proc/self/maps | wc -c; cat /proc/self/environ /proc/$PPID/maps; echo then",
        ])
        .output()
        .unwrap();
    assert_eq!(said(&output), "1\nthen\n");
}

#[test]
fn it_passes_on_how_the_program_ended() {
    let ended = |script: &str| {
        Command::new(CONFINE)
            .args(["--", "/bin/sh", "-c", script])
            .status()
            .unwrap()
            .code()
    };
    assert_eq!(ended("exit 7"), Some(7));
    assert_eq!(ended("kill -KILL $$"), Some(128 + libc::SIGKILL));
}

#[test]
fn it_passes_on_a_request_to_stop() {
    let mut confined = Command::new(CONFINE)
        .args([
            "--",
            "/bin/sh",
            "-c",
            "trap 'echo stopped; exit 3' TERM; echo up; while :; do sleep 0.05; done",
        ])
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut stdout = confined.stdout.take().unwrap();
    let mut up = [0; 3];
    stdout.read_exact(&mut up).unwrap();
    // SAFETY: integers only, for a child not waited for yet.
    checked(unsafe { libc::kill(confined.id().cast_signed(), libc::SIGTERM) }).unwrap();
    let mut rest = String::new();
    stdout.read_to_string(&mut rest).unwrap();
    assert_eq!(rest, "stopped\n");
    assert_eq!(confined.wait().unwrap().code(), Some(3));
}

#[test]
fn it_ends_with_the_program_that_asked_for_it() {
    // The shell starts a confined `cat` that waits on this test, then ends.
    let mut asking = Command::new("/bin/sh")
        .arg("-c")
        .arg(format!(
            "exec 3<&0; {CONFINE} -- /bin/sh -c 'sleep 30 & echo up; exec cat' <&3 & read -r _ <&3"
        ))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut heard = [0; 3];
    let mut stdout = asking.stdout.take().unwrap();
    stdout.read_exact(&mut heard).unwrap();
    asking.kill().unwrap();
    asking.wait().unwrap();
    // The end of its output comes once `cat`, whose input stays
    // open, and `sleep` are gone.
    assert_eq!(stdout.read_to_end(&mut Vec::new()).unwrap(), 0);
}

#[test]
fn a_path_that_is_not_there_runs_nothing() {
    let fixture = Fixture::new();
    let missing = fixture.given("missing");
    let output = Command::new(CONFINE)
        .arg("--read")
        .arg(&missing)
        .args(["--", "/bin/echo", "ran"])
        .output()
        .unwrap();
    assert_eq!(output.status.code(), Some(126));
    assert_eq!(said(&output), "");
    assert_eq!(
        String::from_utf8(output.stderr).unwrap(),
        format!(
            "domicile-confine: cannot allow {}: No such file or directory (os error 2)\n",
            missing.display()
        )
    );
}
