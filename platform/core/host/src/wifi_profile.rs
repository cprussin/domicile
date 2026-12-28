//! Whether NetworkManager joins a saved network by itself.
//!
//! NetworkManager changes a profile only by writing all of it, which a page
//! must not do: a profile also says which DNS servers to ask and which files
//! to read as root. So the compositor writes it back with this one setting
//! changed.

use std::collections::HashMap;

use zbus::{Connection, OwnedVariant, Variant};

use crate::exact_call::is_path_within;

const SERVICE: &str = "org.freedesktop.NetworkManager";
/// The path every profile is under.
const SETTINGS: &str = "/org/freedesktop/NetworkManager/Settings";
const PROFILE: &str = "org.freedesktop.NetworkManager.Settings.Connection";

/// A profile's settings, by section.
type Settings = HashMap<String, HashMap<String, OwnedVariant>>;

/// Sets whether NetworkManager joins the network saved as `profile` by itself.
/// It keeps the profile's secrets, which a read leaves out.
pub async fn set_auto_join(
    system_bus: &Connection,
    profile: &str,
    auto_join: bool,
) -> zbus::Result<()> {
    if !is_path_within(SETTINGS, profile) {
        return Err(zbus::Error::InvalidObjectPath);
    }
    let read = system_bus
        .call_method(Some(SERVICE), profile, Some(PROFILE), "GetSettings", &())
        .await?;
    let mut settings: Settings = read.body().deserialize()?;
    settings
        .entry("connection".into())
        .or_default()
        .insert("autoconnect".into(), Variant::from(auto_join).try_into()?);
    system_bus
        .call_method(
            Some(SERVICE),
            profile,
            Some(PROFILE),
            "Update",
            &(settings,),
        )
        .await?;
    Ok(())
}
