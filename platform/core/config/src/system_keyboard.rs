use schemars::JsonSchema;
use serde::Serialize;

use crate::Config;

/// The keyboard the computer was set up with, as `localectl` shows it.
///
/// The desktop types on it when the config sets no layout of its own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, JsonSchema)]
pub struct SystemKeyboard {
    pub xkb_layout: String,
    pub xkb_variant: String,
    pub xkb_model: String,
    pub xkb_options: Vec<String>,
}

/// `config`, on `system`'s layout unless `written`, the JSON it was read from,
/// sets one.
///
/// Read from the JSON because the parsed config has `us` either way. Any part
/// of a layout is the config's own, since a variant means nothing beside
/// another layout. Options go with any layout, so on their own they replace
/// only the system's options.
pub(crate) fn typed_on_the_systems(
    config: Config,
    written: &serde_json::Value,
    system: Option<&SystemKeyboard>,
) -> Config {
    let sets = |field: &str| {
        written
            .pointer("/input/keyboard")
            .is_some_and(|keyboard| keyboard.get(field).is_some())
    };
    match system {
        Some(system) if !LAYOUT_FIELDS.into_iter().any(sets) => {
            let mut config = config;
            let keyboard = &mut config.input.keyboard;
            keyboard.xkb_layout = system.xkb_layout.clone();
            keyboard.xkb_variant = system.xkb_variant.clone();
            keyboard.xkb_model = system.xkb_model.clone();
            if !sets("xkb_options") {
                keyboard.xkb_options = system.xkb_options.clone();
            }
            config
        }
        _ => config,
    }
}

/// The fields of `input.keyboard` that say which layout to type on.
const LAYOUT_FIELDS: [&str; 5] = [
    "keymaps",
    "xkb_layout",
    "xkb_model",
    "xkb_rules",
    "xkb_variant",
];
