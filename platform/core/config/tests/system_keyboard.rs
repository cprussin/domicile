//! The keyboard the computer was set up with, which a config that sets no
//! layout types on.

use domicile_config::{ConfigKey, ConfigStore, KeyboardConfig, SystemKeyboard, Written};

fn german() -> SystemKeyboard {
    SystemKeyboard {
        xkb_layout: "de".into(),
        xkb_variant: "nodeadkeys".into(),
        xkb_model: "pc105".into(),
        xkb_options: vec!["compose:ralt".into()],
    }
}

/// `text` on a computer set up with [`german`].
fn on_a_german_computer(text: &str) -> ConfigStore {
    let mut store = ConfigStore::new(Written::parse(text).expect("the fixture parses"));
    store.set_system_keyboard(german());
    store
}

fn typed_on(store: &ConfigStore) -> (&str, &str, &str, &[String]) {
    let KeyboardConfig {
        xkb_layout,
        xkb_variant,
        xkb_model,
        xkb_options,
        ..
    } = &store.current().input.keyboard;
    (xkb_layout, xkb_variant, xkb_model, xkb_options)
}

#[test]
fn a_config_with_no_keyboard_types_on_the_computers() {
    assert_eq!(
        typed_on(&on_a_german_computer("{}")),
        ("de", "nodeadkeys", "pc105", &["compose:ralt".into()][..])
    );
}

#[test]
fn a_layout_the_config_sets_wins_even_the_default_one() {
    for (keyboard, layout, variant) in [
        (r#"{ "xkb_layout": "us" }"#, "us", ""),
        (r#"{ "xkb_variant": "dvp" }"#, "us", "dvp"),
        (r#"{ "xkb_model": "pc104" }"#, "us", ""),
        (r#"{ "xkb_rules": "evdev" }"#, "us", ""),
        (r#"{ "keymaps": [{ "name": "us" }] }"#, "us", ""),
    ] {
        let store =
            on_a_german_computer(&format!(r#"{{ "input": {{ "keyboard": {keyboard} }} }}"#));
        let (typed_layout, typed_variant, _, options) = typed_on(&store);
        assert_eq!(
            (typed_layout, typed_variant),
            (layout, variant),
            "{keyboard}"
        );
        assert!(options.is_empty(), "{keyboard}");
    }
}

#[test]
fn options_alone_replace_the_computers_options_and_keep_its_layout() {
    let store =
        on_a_german_computer(r#"{ "input": { "keyboard": { "xkb_options": ["caps:escape"] } } }"#);
    assert_eq!(
        typed_on(&store),
        ("de", "nodeadkeys", "pc105", &["caps:escape".into()][..])
    );
}

#[test]
fn it_holds_through_reloads_and_temporary_changes() {
    let mut store = on_a_german_computer("{}");
    let layout: Vec<ConfigKey> = ["input", "keyboard", "xkb_layout"]
        .map(|key| ConfigKey::Name(key.into()))
        .into();

    store
        .reload_from_str(r#"{ "theme": { "mode": "light" } }"#)
        .expect("the edit parses");
    assert_eq!(typed_on(&store).0, "de");

    store
        .set_override(layout.clone(), "fr".into())
        .expect("a layout can change");
    assert_eq!(typed_on(&store).0, "fr");
    assert_eq!(
        store.written().input.keyboard.xkb_layout,
        "de",
        "the file still sets none"
    );

    store
        .reset_overrides(&[layout])
        .expect("it can change back");
    assert_eq!(typed_on(&store).0, "de");
}
