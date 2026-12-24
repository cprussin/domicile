//! `domicile-miracast`: the Miracast service, started by D-Bus on the shell's
//! first call. See `src/service.rs` for what it serves.

use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use domicile_miracast::cast::Buses;
use domicile_miracast::service::{self, Miracast, State};
use domicile_miracast::{
    mice::{self, MiceError},
    p2p::{self, P2pError},
};

/// How long after a Wi-Fi Direct search fails the next starts.
const SEARCH_AGAIN_AFTER: Duration = Duration::from_secs(30);

fn main() -> Result<(), zbus::Error> {
    let state = Arc::new(Mutex::new(State::default()));
    let system = zbus::block_on(zbus::Connection::system())?;
    let session_bus = zbus::block_on(zbus::Connection::session())?;
    let buses = Arc::new(Buses {
        session: session_bus.clone(),
        system: system.clone(),
    });
    let served = zbus::block_on(
        zbus::connection::Builder::session()
            .name(service::NAME)
            .serve_at(
                service::PATH,
                Miracast {
                    state: state.clone(),
                    buses,
                    name: hostname(),
                },
            )
            .build(),
    )?;

    let finders = [
        {
            let (state, served, system) = (state.clone(), served.clone(), system.clone());
            thread::spawn(move || {
                let failed = |why: &P2pError| {
                    // No NetworkManager or no Wi-Fi Direct here: this computer
                    // casts over the LAN only, which is its setup, not a failure.
                    #[expect(
                        clippy::print_stderr,
                        reason = "domicile-miracast has no log levels; cast finding no TVs is an error"
                    )]
                    if !why.is_unavailable() {
                        eprintln!("domicile-miracast: no TVs over Wi-Fi Direct: {why}");
                    }
                };
                let Err(why) = p2p::keep_finding(
                    &system,
                    SEARCH_AGAIN_AFTER,
                    |peers| service::peers_found(&state, &served, peers),
                    failed,
                );
                failed(&why);
            })
        },
        {
            let (state, served) = (state.clone(), served.clone());
            thread::spawn(move || {
                #[expect(
                    clippy::print_stderr,
                    reason = "domicile-miracast has no log levels; cast finding no TVs is an error"
                )]
                let failed = |why: &MiceError| {
                    eprintln!("domicile-miracast: no TVs over the LAN: {why}");
                };
                let found = mice::find(
                    &system,
                    |displays| service::displays_found(&state, &served, displays),
                    failed,
                );
                if let Err(why) = found {
                    failed(&why);
                }
            })
        },
    ];
    for finder in finders {
        let _ = finder.join();
    }
    // Both finders gave up; casts already running carry on.
    loop {
        thread::park();
    }
}

/// This computer's name, as LAN TVs show it.
fn hostname() -> String {
    let mut name = [0u8; 256];
    // SAFETY: `gethostname` writes at most `name.len()` bytes into `name`.
    match unsafe { libc::gethostname(name.as_mut_ptr().cast(), name.len()) } {
        0 => String::from_utf8_lossy(name.split(|byte| *byte == 0).next().unwrap_or_default())
            .into_owned(),
        _ => "Domicile".to_string(),
    }
}
