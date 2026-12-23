//! `domicile-assistant`: the desk's assistant, started by D-Bus on the shell's
//! first call. See `src/service.rs` for what it serves.

use std::thread;

use domicile_assistant::account::Accounts;
use domicile_assistant::desk::Server;
use domicile_assistant::http::Endpoints;
use domicile_assistant::keyring::SecretService;
use domicile_assistant::service::{self, Assistant};
use domicile_assistant::talk::{End, Talk};

fn main() -> Result<(), zbus::Error> {
    let bus = zbus::block_on(zbus::Connection::session())?;
    let talk = Talk::new(
        Accounts::new(SecretService(bus.clone()), Endpoints::openai()),
        Box::new(|pass| {
            Server::start(pass).map(|(server, desk)| {
                let end: End = Box::new(move || server.end());
                (end, desk)
            })
        }),
        Box::new({
            let bus = bus.clone();
            move || service::changed(&bus)
        }),
    );
    zbus::block_on(bus.object_server().at(service::PATH, Assistant(talk)))?;
    zbus::block_on(bus.request_name(service::NAME))?;
    loop {
        thread::park();
    }
}
