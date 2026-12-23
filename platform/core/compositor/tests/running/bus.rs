//! A private `dbus-daemon`, standing in for the session bus or the system bus.

use std::io::{BufRead, BufReader};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use zbus::Connection;

/// How long the compositor gets to take a name on the bus.
const PATIENCE: Duration = Duration::from_secs(20);

/// A private bus. Stopped on drop.
pub struct Bus {
    daemon: Child,
    pub address: String,
    directory: tempfile::TempDir,
}

impl Bus {
    /// A bus with its own config, since a distribution's `session.conf`
    /// may be missing or name things this machine lacks.
    pub fn started() -> Bus {
        let directory = tempfile::tempdir().expect("a directory");
        std::fs::write(
            directory.path().join("bus.conf"),
            format!(
                r#"<busconfig>
  <type>session</type>
  <listen>unix:path={}</listen>
  <policy context="default">
    <allow send_destination="*" eavesdrop="true"/>
    <allow eavesdrop="true"/>
    <allow own="*"/>
  </policy>
</busconfig>"#,
                directory.path().join("bus").display()
            ),
        )
        .expect("the config is written");
        Bus {
            daemon: daemon_in(directory.path()),
            // Without the daemon's GUID, as a login session's address has none,
            // so it names the bus after a restart too.
            address: format!("unix:path={}", directory.path().join("bus").display()),
            directory,
        }
    }

    /// Kills the bus and everything's connection to it.
    pub fn stop(&mut self) {
        self.daemon.kill().expect("the bus is killed");
        self.daemon.wait().expect("the bus ends");
    }

    /// Starts a bus that was stopped, at the same address.
    pub fn start_again(&mut self) {
        self.daemon = daemon_in(self.directory.path());
    }

    /// A client on the bus.
    pub fn client(&self) -> Connection {
        zbus::block_on(zbus::connection::Builder::address(self.address.as_str()).build())
            .expect("the bus takes a client")
    }

    /// A client on the bus, once the compositor has taken `name`.
    pub fn client_once(&self, name: &str) -> Connection {
        let connection = self.client();
        let bus = zbus::block_on(zbus::fdo::DBusProxy::new(&connection)).expect("the bus");
        let until = Instant::now() + PATIENCE;
        while !zbus::block_on(bus.name_has_owner(name.try_into().expect("a name")))
            .expect("the bus answers")
        {
            assert!(Instant::now() < until, "the compositor never took {name}");
            std::thread::sleep(Duration::from_millis(20));
        }
        connection
    }
}

/// The daemon with the config in `directory`, once it takes connections.
fn daemon_in(directory: &Path) -> Child {
    let mut daemon = Command::new("dbus-daemon")
        .arg("--nofork")
        .arg("--print-address")
        .arg(format!(
            "--config-file={}",
            directory.join("bus.conf").display()
        ))
        .stdout(Stdio::piped())
        .spawn()
        .expect("dbus-daemon starts; it is in `nix develop .#full`");
    let mut address = String::new();
    BufReader::new(daemon.stdout.take().expect("stdout was piped"))
        .read_line(&mut address)
        .expect("dbus-daemon prints its address");
    assert!(!address.trim().is_empty(), "dbus-daemon gave no address");
    daemon
}

impl Drop for Bus {
    fn drop(&mut self) {
        let _ = self.daemon.kill();
        let _ = self.daemon.wait();
    }
}
