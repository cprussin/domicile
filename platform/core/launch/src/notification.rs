//! Sends desktop notifications from the supervisor.
//!
//! Errors after startup, such as a config edit that fails to build, happen
//! when nobody is watching the terminal. They are sent as a standard `Notify`
//! on the session bus, which the compositor serves.

use std::collections::HashMap;
use std::time::Duration;

use zbus::export::ordered_stream::OrderedStreamExt;
use zbus::message::Type;
use zbus::Variant;

/// The notification server's name and interface.
const NOTIFICATIONS: &str = "org.freedesktop.Notifications";

/// The application name shown on notifications.
const APP_NAME: &str = "Domicile";

/// Critical urgency, so the notification stays until dismissed. The desktop
/// does not match the config until the user fixes it.
const CRITICAL: u8 = 2;

/// How long a `Notify` waits for a reply. Without it, an unresponsive server
/// would block the config watcher's thread and every later reload.
pub const ANSWER_WITHIN: Duration = Duration::from_secs(2);

/// Builds a connection whose calls time out after [`ANSWER_WITHIN`].
pub fn connected(builder: zbus::connection::Builder<'_>) -> Result<zbus::Connection, zbus::Error> {
    zbus::block_on(builder.method_timeout(ANSWER_WITHIN).build())
}

/// Connects to the session bus with [`connected`].
pub fn session_bus() -> Result<zbus::Connection, zbus::Error> {
    connected(zbus::connection::Builder::session())
}

/// Shows a notification through the server on `bus`, drawn with `icon`: an
/// icon's name or a path, as `app_icon` takes it, or empty for Domicile's.
/// Returns its id.
pub fn notify(
    bus: &zbus::Connection,
    icon: &str,
    summary: &str,
    body: &str,
) -> Result<u32, zbus::Error> {
    send(bus, icon, summary, body, &[])
}

/// The key of the one button [`notify_with_button`] gives.
const BUTTON: &str = "button";

/// Shows what [`notify`] does, with a button that says `button`, and waits
/// until the user presses it, or the notification goes. Returns whether it was
/// pressed.
pub fn notify_with_button(
    bus: &zbus::Connection,
    icon: &str,
    summary: &str,
    body: &str,
    button: &str,
) -> Result<bool, zbus::Error> {
    // Listening before asking: the user may press it before `Notify` returns
    // the id.
    let rule = zbus::MatchRule::builder()
        .msg_type(Type::Signal)
        .interface(NOTIFICATIONS)
        .build()?;
    let mut signals = zbus::block_on(zbus::MessageStream::for_match_rule(rule, bus, None))?;
    let id = send(bus, icon, summary, body, &[BUTTON, button])?;
    while let Some(signal) = zbus::block_on(signals.next()) {
        let signal = signal?;
        let header = signal.header();
        match header.member().map(|member| member.as_str()) {
            Some("ActionInvoked") => {
                let (pressed, key): (u32, String) = signal.body().deserialize()?;
                if pressed == id && key == BUTTON {
                    return Ok(true);
                }
            }
            Some("NotificationClosed") => {
                let (closed, _reason): (u32, u32) = signal.body().deserialize()?;
                if closed == id {
                    return Ok(false);
                }
            }
            _ => {}
        }
    }
    // The bus ended, as it does with the session.
    Ok(false)
}

/// Sends `Notify`, with `actions` as it takes them: each key, then its label.
fn send(
    bus: &zbus::Connection,
    icon: &str,
    summary: &str,
    body: &str,
    actions: &[&str],
) -> Result<u32, zbus::Error> {
    let hints = HashMap::from([("urgency", Variant::from(CRITICAL))]);
    zbus::block_on(bus.call_method(
        Some(NOTIFICATIONS),
        "/org/freedesktop/Notifications",
        Some(NOTIFICATIONS),
        "Notify",
        &(APP_NAME, 0_u32, icon, summary, body, actions, hints, -1_i32),
    ))?
    .body()
    .deserialize()
}

/// Takes notification `id` down, if it is still up.
pub fn close(bus: &zbus::Connection, id: u32) -> Result<(), zbus::Error> {
    zbus::block_on(bus.call_method(
        Some(NOTIFICATIONS),
        "/org/freedesktop/Notifications",
        Some(NOTIFICATIONS),
        "CloseNotification",
        &(id,),
    ))
    .map(drop)
}
