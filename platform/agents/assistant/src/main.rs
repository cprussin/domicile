//! `domicile-assistant`: the desk's assistant, started by D-Bus on the shell's
//! first call. See `src/service.rs` for what it serves.

use std::process::Command;
use std::sync::Arc;
use std::thread;

use domicile_assistant::account::Accounts;
use domicile_assistant::desk::Server;
use domicile_assistant::desktops::Desktops;
use domicile_assistant::http::Endpoints;
use domicile_assistant::keyring::SecretService;
use domicile_assistant::maker::Maker;
use domicile_assistant::service::{self, Assistant};
use domicile_assistant::talk::{End, Talk};
use domicile_assistant::tryout::TryOut;
use domicile_xdg::base_dirs::{home, process_env, BaseDir};

fn main() -> Result<(), zbus::Error> {
    let bus = zbus::block_on(zbus::Connection::session())?;
    let home = |dir| home(dir, &process_env).expect("a user's service has a home");
    let desktops = Desktops::at(home(BaseDir::Data).join("domicile/desktops"));
    let cache = home(BaseDir::Cache).join("domicile/tried-desktops");
    let talk = Talk::new(
        Accounts::new(SecretService(bus.clone()), Endpoints::openai()),
        Box::new(move |pass| {
            Server::start(pass).map(|(server, desk)| {
                let tries = TryOut::new(Arc::new(|| Command::new("domicile")), cache.clone());
                let maker = Maker::new(desk, tries.clone(), desktops.clone());
                let end: End = Box::new(move || {
                    server.end();
                    tries.end();
                });
                (end, maker)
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
