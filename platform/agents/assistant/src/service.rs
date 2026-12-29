//! `com.domicile_desktop.Assistant`, on the session bus: how the shell reaches
//! the assistant.
//!
//! Only the desktop may call it. Any program on the bus could otherwise ask
//! the assistant to work the desk, or allow its steps, and a program the
//! assistant itself ran could too.

use std::future::poll_fn;
use std::sync::{mpsc, Arc, Mutex, PoisonError};
use std::task::{Poll, Waker};
use std::thread;

use zbus::fdo::{DBusProxy, Error, Result};
use zbus::message::Header;
use zbus::names::BusName;
use zbus::Connection;

use crate::desk::Works;
use crate::keyring::Keyring;
use crate::talk::Talk;
use crate::turn::Request;
use crate::Failure;

pub const NAME: &str = "com.domicile_desktop.Assistant";
pub const PATH: &str = "/com/domicile_desktop/Assistant";
const INTERFACE: &str = "com.domicile_desktop.Assistant1";

/// A name the desktop alone holds: the compositor makes the shell's calls, so
/// both come from one process.
const DESKTOP: &str = "org.freedesktop.impl.portal.desktop.domicile";

/// The object the shell calls. Any program may ask who is signed in and sign
/// them out, and set API keys, as Settings does: each can do so in the keyring
/// itself, too. The rest is the desktop's alone.
pub struct Assistant<K, W>(pub Arc<Talk<K, W>>);

/// Why an API key was not kept or forgotten.
#[derive(Debug, zbus::DBusError)]
#[zbus(prefix = "com.domicile_desktop.Assistant1.Error")]
pub enum KeyRefusal {
    #[zbus(error)]
    Bus(zbus::Error),
    /// The keyring can't be used.
    Keyring(String),
}

#[zbus::interface(name = "com.domicile_desktop.Assistant1")]
impl<K: Keyring + 'static, W: Works + 'static> Assistant<K, W> {
    /// What to show, in JSON ([`crate::state::State`]). Read again after each
    /// `Changed`, which carries nothing, as any program hears it.
    async fn state(
        &self,
        #[zbus(connection)] bus: &Connection,
        #[zbus(header)] call: Header<'_>,
    ) -> Result<String> {
        from_the_desktop(bus, &call).await?;
        let state = self.aside(|talk| talk.state()).await?;
        serde_json::to_string(&state).map_err(|why| Error::Failed(why.to_string()))
    }

    /// Who is signed in, in JSON ([`crate::state::Who`]).
    async fn account(&self) -> Result<String> {
        let state = self.aside(|talk| talk.state()).await?;
        serde_json::to_string(&state.account).map_err(|why| Error::Failed(why.to_string()))
    }

    /// Whose API keys the user has, in JSON ([`crate::provider::Provider`]).
    async fn keys(&self) -> Result<String> {
        let state = self.aside(|talk| talk.state()).await?;
        serde_json::to_string(&state.keys).map_err(|why| Error::Failed(why.to_string()))
    }

    /// Keeps the user's `key` for `provider`, or forgets the one it has when
    /// `key` is empty.
    async fn set_key(&self, provider: String, key: String) -> std::result::Result<(), KeyRefusal> {
        let provider = serde_json::from_value(provider.into())
            .map_err(|why| zbus::Error::from(Error::InvalidArgs(why.to_string())))?;
        self.aside(move |talk| {
            let key = key.trim();
            talk.set_key(provider, (!key.is_empty()).then_some(key))
        })
        .await
        .map_err(zbus::Error::from)?
        .map_err(|why: Failure| KeyRefusal::Keyring(why.to_string()))
    }

    /// Starts signing in, answering the page to open.
    async fn sign_in(
        &self,
        #[zbus(connection)] bus: &Connection,
        #[zbus(header)] call: Header<'_>,
    ) -> Result<String> {
        from_the_desktop(bus, &call).await?;
        self.aside(Talk::sign_in)
            .await?
            .map_err(|why: Failure| Error::Failed(why.to_string()))
    }

    async fn cancel_sign_in(
        &self,
        #[zbus(connection)] bus: &Connection,
        #[zbus(header)] call: Header<'_>,
    ) -> Result<()> {
        from_the_desktop(bus, &call).await?;
        self.aside(|talk| talk.cancel_sign_in()).await
    }

    async fn sign_out(&self) -> Result<()> {
        self.aside(|talk| talk.sign_out()).await
    }

    /// Does what the user asks: `request` is [`crate::turn::Request`] in JSON.
    async fn ask(
        &self,
        #[zbus(connection)] bus: &Connection,
        #[zbus(header)] call: Header<'_>,
        request: String,
    ) -> Result<()> {
        let request = the_desktops(bus, &call, &request).await?;
        self.aside(move |talk| talk.ask(request)).await
    }

    /// Answers the step asked about as `id`: `no`, `yes`, or
    /// `yes-from-now-on` ([`crate::turn::Answer`]).
    async fn answer(
        &self,
        #[zbus(connection)] bus: &Connection,
        #[zbus(header)] call: Header<'_>,
        id: String,
        answer: String,
    ) -> Result<()> {
        from_the_desktop(bus, &call).await?;
        let answer = serde_json::from_value(answer.into())
            .map_err(|why| Error::InvalidArgs(why.to_string()))?;
        self.aside(move |talk| talk.answer(&id, answer)).await
    }

    /// Starts a call, or keeps the one under way going, which ends when it is
    /// not kept. Each thing the user wants done on it is asked for as
    /// `request`, [`crate::turn::Request`] in JSON, with their words.
    async fn call(
        &self,
        #[zbus(connection)] bus: &Connection,
        #[zbus(header)] call: Header<'_>,
        request: String,
    ) -> Result<()> {
        let request = the_desktops(bus, &call, &request).await?;
        self.aside(move |talk| talk.call(request)).await
    }

    async fn hang_up(
        &self,
        #[zbus(connection)] bus: &Connection,
        #[zbus(header)] call: Header<'_>,
    ) -> Result<()> {
        from_the_desktop(bus, &call).await?;
        self.aside(|talk| talk.hang_up()).await
    }

    async fn stop(
        &self,
        #[zbus(connection)] bus: &Connection,
        #[zbus(header)] call: Header<'_>,
    ) -> Result<()> {
        from_the_desktop(bus, &call).await?;
        self.aside(|talk| talk.stop()).await
    }

    /// Stops, and forgets the conversation.
    async fn clear(
        &self,
        #[zbus(connection)] bus: &Connection,
        #[zbus(header)] call: Header<'_>,
    ) -> Result<()> {
        from_the_desktop(bus, &call).await?;
        self.aside(|talk| talk.clear()).await
    }
}

impl<K: Keyring + 'static, W: Works + 'static> Assistant<K, W> {
    /// What `work` answers, from a thread of its own: it waits for the
    /// keyring and tells the shell of changes, both over the bus, which it
    /// can't while the bus waits for it.
    async fn aside<T: Send + 'static>(
        &self,
        work: impl FnOnce(&Arc<Talk<K, W>>) -> T + Send + 'static,
    ) -> Result<T> {
        let waker: Arc<Mutex<Option<Waker>>> = Arc::default();
        let (done, answer) = mpsc::channel();
        thread::spawn({
            let (talk, waker) = (Arc::clone(&self.0), Arc::clone(&waker));
            move || {
                // The caller may have gone.
                let _ = done.send(work(&talk));
                let waker = waker.lock().unwrap_or_else(PoisonError::into_inner).take();
                if let Some(waker) = waker {
                    waker.wake();
                }
            }
        });
        let answer = Mutex::new(answer);
        poll_fn(|context| {
            // Left before looking, so an answer in between still wakes it.
            *waker.lock().unwrap_or_else(PoisonError::into_inner) = Some(context.waker().clone());
            let answer = answer.lock().unwrap_or_else(PoisonError::into_inner);
            match answer.try_recv() {
                Ok(answer) => Poll::Ready(Ok(answer)),
                Err(mpsc::TryRecvError::Empty) => Poll::Pending,
                Err(mpsc::TryRecvError::Disconnected) => {
                    Poll::Ready(Err(Error::Failed("the assistant broke".into())))
                }
            }
        })
        .await
    }
}

/// The request in `request`, which only the desktop may make.
async fn the_desktops(bus: &Connection, call: &Header<'_>, request: &str) -> Result<Request> {
    from_the_desktop(bus, call).await?;
    serde_json::from_str(request).map_err(|why| Error::InvalidArgs(why.to_string()))
}

/// Refuses `call` unless the desktop made it.
async fn from_the_desktop(bus: &Connection, call: &Header<'_>) -> Result<()> {
    let refused = || Error::AccessDenied("only the desktop may call the assistant".into());
    let sender = call.sender().ok_or_else(refused)?.to_owned();
    let names = DBusProxy::new(bus).await?;
    let desktop = names
        .get_connection_unix_process_id(BusName::try_from(DESKTOP)?)
        .await
        .map_err(|_| refused())?;
    match names.get_connection_unix_process_id(sender.into()).await? {
        pid if pid == desktop => Ok(()),
        _ => Err(refused()),
    }
}

/// Tells the shell to read the state again.
pub fn changed(bus: &Connection) {
    // Fails only once the bus is gone, and the shell with it.
    let _ = zbus::block_on(bus.emit_signal(None::<()>, PATH, INTERFACE, "Changed", &()));
}
