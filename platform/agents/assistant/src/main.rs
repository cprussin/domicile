//! `domicile-assistant`: the desk's assistant, started by D-Bus on the shell's
//! first call. See `src/service.rs` for what it serves.

use std::process::Command;
use std::sync::{mpsc, Arc};

use domicile_assistant::account::Accounts;
use domicile_assistant::desk::Server;
use domicile_assistant::desktops::Desktops;
use domicile_assistant::http::Endpoints;
use domicile_assistant::keyring::SecretService;
use domicile_assistant::maker::{Job, Maker};
use domicile_assistant::phone;
use domicile_assistant::service::{self, Assistant};
use domicile_assistant::showing::{self, Showing};
use domicile_assistant::talk::{End, Purpose, Talk};
use domicile_assistant::tryout::TryOut;
use domicile_host::{made_desktops, shell_answers};
use domicile_xdg::base_dirs::{domicile_state, home, process_env, BaseDir};

fn main() -> Result<(), zbus::Error> {
    let bus = zbus::block_on(zbus::Connection::session())?;
    let desktops = Desktops::at(
        made_desktops::directory(&in_home(BaseDir::Data)),
        shell_answers::saved_file(
            domicile_state(&process_env).expect("a user's service has a home"),
        ),
    );
    let (asks, asked) = mpsc::channel();
    let showing = Showing::new(Arc::new(domicile), desktops.clone(), asks);
    let talk = Talk::new(
        Accounts::new(SecretService(bus.clone()), Endpoints::real()),
        Box::new({
            let showing = Arc::clone(&showing);
            move |purpose| {
                let (server, job) = match purpose {
                    Purpose::Asked { pass } => {
                        let (server, desk) = Server::start(pass)?;
                        (Some(server), Job::Any(desk))
                    }
                    Purpose::Change { desktop } => (None, Job::Change(desktop.to_string())),
                };
                let tries = tries();
                let maker = Maker::new(job, tries.clone(), desktops.clone(), Arc::clone(&showing));
                let end: End = Box::new(move || {
                    if let Some(server) = &server {
                        server.end();
                    }
                    tries.end();
                });
                Ok((end, maker))
            }
        }),
        Box::new(phone::picked_up),
        Box::new({
            let bus = bus.clone();
            move || service::changed(&bus)
        }),
    );
    zbus::block_on(
        bus.object_server()
            .at(service::PATH, Assistant(Arc::clone(&talk))),
    )?;
    zbus::block_on(bus.request_name(service::NAME))?;
    showing::serve(asked, &talk, &showing, &(Arc::new(tries) as Arc<_>));
    unreachable!("`showing` can always send more")
}

fn domicile() -> Command {
    Command::new("domicile")
}

fn tries() -> TryOut {
    TryOut::new(
        Arc::new(domicile),
        in_home(BaseDir::Cache).join("domicile/tried-desktops"),
    )
}

fn in_home(dir: BaseDir) -> std::path::PathBuf {
    home(dir, &process_env).expect("a user's service has a home")
}
