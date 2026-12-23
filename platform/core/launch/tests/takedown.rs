//! Tests for telling the user their shell was taken out of the gallery.

use std::cell::{Cell, RefCell};

use domicile_launch::takedown::Takedowns;

const INDEX: &str = r#"{
    "held": [],
    "shells": [{"name": "Harbor", "package": "harbor-shell", "slug": "harbor"}],
    "takenDown": [
        {"name": "Magpie", "package": "magpie-shell", "slug": "magpie", "why": "It copied."},
        {"name": "Crow", "package": "@corvid/crow", "slug": "crow", "why": "It copied."}
    ]
}"#;

/// The gallery and the desk in memory.
struct Desk {
    index: Result<String, String>,
    fetched: Cell<u32>,
    shown: RefCell<Vec<String>>,
}

impl Desk {
    fn new(index: Result<&str, &str>) -> Self {
        Self {
            index: index.map(str::to_string).map_err(str::to_string),
            fetched: Cell::new(0),
            shown: RefCell::new(Vec::new()),
        }
    }

    fn check(&self, takedowns: &mut Takedowns, spec: &str) -> Result<(), String> {
        takedowns.check(
            spec,
            &|| {
                self.fetched.set(self.fetched.get() + 1);
                self.index.clone().map(String::into_bytes)
            },
            &|address| {
                self.shown.borrow_mut().push(address.to_string());
                Ok(())
            },
        )
    }
}

#[test]
fn a_shell_taken_down_opens_on_why_once() {
    let desk = Desk::new(Ok(INDEX));
    let mut takedowns = Takedowns::default();
    for _ in 0..2 {
        assert_eq!(desk.check(&mut takedowns, "magpie-shell@1.2.0"), Ok(()));
    }
    assert_eq!(desk.shown.take(), ["domicile://settings/shells/magpie"]);
    // Another one tried later is told of too.
    assert_eq!(desk.check(&mut takedowns, "npm:@corvid/crow@2.0.0"), Ok(()));
    assert_eq!(desk.shown.take(), ["domicile://settings/shells/crow"]);
}

#[test]
fn a_shell_still_in_the_gallery_or_never_in_it_says_nothing() {
    let desk = Desk::new(Ok(INDEX));
    for spec in ["harbor-shell@2.4.0", "my-shell"] {
        assert_eq!(desk.check(&mut Takedowns::default(), spec), Ok(()));
    }
    assert!(desk.shown.take().is_empty());
}

#[test]
fn a_shell_not_from_npm_asks_the_site_nothing() {
    let desk = Desk::new(Ok(INDEX));
    for spec in [
        "/home/me/magpie-shell/shell.ts",
        "@domicile-desktop/manganese",
        "github:magpie/magpie-shell",
    ] {
        assert_eq!(desk.check(&mut Takedowns::default(), spec), Ok(()));
    }
    assert_eq!(desk.fetched.get(), 0);
}

#[test]
fn a_gallery_that_cannot_be_read_says_why() {
    let mut takedowns = Takedowns::default();
    assert_eq!(
        Desk::new(Err("no network")).check(&mut takedowns, "magpie-shell"),
        Err("cannot read the shell gallery: no network".to_string())
    );
    assert!(Desk::new(Ok("<html>"))
        .check(&mut takedowns, "magpie-shell")
        .unwrap_err()
        .starts_with("the shell gallery's answer cannot be read: "));
}

#[test]
fn a_page_that_did_not_open_is_opened_next_time() {
    let mut takedowns = Takedowns::default();
    let fetch = || Ok(INDEX.as_bytes().to_vec());
    assert_eq!(
        takedowns.check("magpie-shell", &fetch, &|_| Err("locked".to_string())),
        Err("locked".to_string())
    );
    let desk = Desk::new(Ok(INDEX));
    assert_eq!(desk.check(&mut takedowns, "magpie-shell"), Ok(()));
    assert_eq!(desk.shown.take().len(), 1);
}
