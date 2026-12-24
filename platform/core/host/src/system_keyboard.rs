//! The keyboard layout the computer was set up with, from systemd-localed
//! (`localectl`).

use std::time::Duration;

use domicile_config::SystemKeyboard;
use zbus::connection::Builder;
use zbus::proxy::CacheProperties;
use zbus::{proxy, Connection, Proxy};

const LOCALED: &str = "org.freedesktop.locale1";
const LOCALED_PATH: &str = "/org/freedesktop/locale1";

/// How long localed has to answer. The bus starts it when asked.
const ANSWER_WITHIN: Duration = Duration::from_secs(10);

/// The computer's keyboard, or `None` when none was ever set. Blocks until
/// localed answers.
pub fn system_keyboard() -> zbus::Result<Option<SystemKeyboard>> {
    let bus = zbus::block_on(Builder::system().method_timeout(ANSWER_WITHIN).build())?;
    keyboard_on(&bus)
}

/// [`system_keyboard`], from the localed on `bus`.
pub fn keyboard_on(bus: &Connection) -> zbus::Result<Option<SystemKeyboard>> {
    let localed: Proxy = zbus::block_on(
        proxy::Builder::new(bus)
            .destination(LOCALED)
            .path(LOCALED_PATH)
            .interface(LOCALED)
            .cache_properties(CacheProperties::No)
            .build(),
    )?;
    let property = |name: &str| zbus::block_on(localed.get_property::<String>(name));
    let xkb_layout = property("X11Layout")?;
    if xkb_layout.is_empty() {
        return Ok(None);
    }
    Ok(Some(SystemKeyboard {
        xkb_layout,
        xkb_variant: property("X11Variant")?,
        xkb_model: property("X11Model")?,
        xkb_options: property("X11Options")?
            .split(',')
            .filter(|option| !option.is_empty())
            .map(str::to_string)
            .collect(),
    }))
}
