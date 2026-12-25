//! What the config says to the shell: the keysym-to-key map it resolves its
//! keybindings against, and the values of its options.
//!
//! A shell binds chords by keysym, but presses arrive as keys. The compositor
//! compiles the keymap, so it sends the map. See
//! [`domicile_protocol::HostMessage::ShellConfig`] and
//! `docs/architecture/KEYBINDINGS.md`.

use std::collections::BTreeMap;

use domicile_config::{Config, Keymap};
use smithay::input::keyboard::xkb;

use crate::keymap::{Keyboard, UnknownLayout};

/// Every keysym `keymap` can type, mapped to every key it is on, lowest first.
/// A letter, digit or symbol it cannot type is on its keys of a plain `us`
/// keyboard, so `Meta+l` works on a layout with no Latin letters.
///
/// Compiles the keymap itself because this runs before the compositor state,
/// which owns the seat's keymap, exists. The same keymap always compiles the
/// same.
pub fn keys(keymap: &Keymap) -> Result<BTreeMap<String, Vec<u32>>, UnknownLayout> {
    let typed = Keyboard::compiled(keymap)?.keys();
    let on_us = Keyboard::compiled(&Keymap::default())?.keys();
    Ok(on_us
        .into_iter()
        .filter(|(name, _)| is_ascii_character(name))
        .chain(typed)
        .collect())
}

/// Whether the keysym named `name` types a printable ASCII character. The rest
/// of a keyboard, such as Caps Lock, is where the config's options put it.
fn is_ascii_character(name: &str) -> bool {
    let typed = xkb::keysym_to_utf32(xkb::keysym_from_name(name, xkb::KEYSYM_NO_FLAGS));
    char::from_u32(typed).is_some_and(|character| character.is_ascii_graphic())
}

/// The config's `shell_options` as JSON text. The compositor does not read
/// them; the shell does.
pub fn options(config: &Config) -> String {
    serde_json::to_string(&config.shell_options).expect("a JSON object serializes")
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Evdev codes. On `dvp`, the `p` key types `l`.
    const KEY_ESC: u32 = 1;
    const KEY_4: u32 = 5;
    const KEY_P: u32 = 25;
    const KEY_LEFTBRACE: u32 = 26;
    const KEY_L: u32 = 38;

    fn parsed(text: &str) -> Config {
        Config::parse(text).expect("the fixtures are configs a desk could run")
    }

    #[test]
    fn every_keysym_the_keyboard_types_goes_out_for_a_shell_s_chords() {
        let keys = keys(
            &parsed(r#"{ "input": { "keyboard": { "xkb_variant": "dvp" } } }"#)
                .input
                .keyboard
                .keymaps()[0],
        )
        .expect("the layout compiles");
        assert_eq!(keys.get("l"), Some(&vec![KEY_P]));
        assert_eq!(keys.get("Escape"), Some(&vec![KEY_ESC]));
    }

    #[test]
    fn a_layout_without_latin_letters_keeps_a_us_keyboards_shortcuts() {
        // `ru` types `д` on the `l` key, and no bracket on any.
        let keys = keys(
            &parsed(r#"{ "input": { "keyboard": { "xkb_layout": "ru" } } }"#)
                .input
                .keyboard
                .keymaps()[0],
        )
        .expect("the layout compiles");
        assert_eq!(keys.get("l"), Some(&vec![KEY_L]));
        assert_eq!(keys.get("bracketleft"), Some(&vec![KEY_LEFTBRACE]));
        assert_eq!(keys.get("Cyrillic_de"), Some(&vec![KEY_L]));
        // A keysym the layout does type stays where it is.
        assert_eq!(keys.get("semicolon"), Some(&vec![KEY_4]));
    }

    #[test]
    fn a_key_an_option_takes_away_stays_gone() {
        let keys = keys(
            &parsed(r#"{ "input": { "keyboard": { "xkb_options": ["caps:escape"] } } }"#)
                .input
                .keyboard
                .keymaps()[0],
        )
        .expect("the layout compiles");
        assert_eq!(keys.get("Caps_Lock"), None);
    }

    #[test]
    fn the_shell_s_options_go_out_as_the_config_wrote_them() {
        assert_eq!(
            options(&parsed(
                r#"{ "shell_options": { "clock": { "format": "12h" } } }"#
            )),
            r#"{"clock":{"format":"12h"}}"#
        );
        assert_eq!(options(&parsed("{}")), "{}");
    }

    #[test]
    fn a_keyboard_xkb_cannot_compile_has_no_keys() {
        assert!(keys(
            &parsed(r#"{ "input": { "keyboard": { "xkb_rules": "no-such-rules" } } }"#)
                .input
                .keyboard
                .keymaps()[0]
        )
        .is_err());
    }
}
