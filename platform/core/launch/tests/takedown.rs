//! Tests for telling the user their shell was taken out of the gallery.

use std::cell::{Cell, RefCell};

use domicile_launch::takedown::Takedowns;
use domicile_protocol::Settled;

const INDEX: &str = r#"{
    "held": [],
    "shells": [{"name": "Harbor", "package": "harbor-shell", "slug": "harbor"}],
    "takenDown": [
        {"name": "Magpie", "package": "magpie-shell", "slug": "magpie", "why": "It copied."},
        {"name": "Crow", "package": "@corvid/crow", "slug": "crow", "why": "It asked for passwords."}
    ]
}"#;

/// The gallery, the desk and its user in memory.
struct Desk {
    index: Result<String, String>,
    /// What the user answers.
    says: Settled,
    fetched: Cell<u32>,
    /// Every reason they were asked with.
    asked: RefCell<Vec<String>>,
    left: Cell<u32>,
}

impl Desk {
    fn new(index: Result<&str, &str>, says: Settled) -> Self {
        Self {
            index: index.map(str::to_string).map_err(str::to_string),
            says,
            fetched: Cell::new(0),
            asked: RefCell::new(Vec::new()),
            left: Cell::new(0),
        }
    }

    fn check(&self, takedowns: &mut Takedowns, spec: &str) -> Result<(), String> {
        takedowns.check(
            spec,
            &|| {
                self.fetched.set(self.fetched.get() + 1);
                self.index.clone().map(String::into_bytes)
            },
            &|why| {
                self.asked.borrow_mut().push(why.to_string());
                Ok(Some(self.says))
            },
            &|| {
                self.left.set(self.left.get() + 1);
                Ok(())
            },
        )
    }
}

#[test]
fn a_shell_the_user_keeps_is_asked_about_once() {
    let desk = Desk::new(Ok(INDEX), Settled::Declined);
    let mut takedowns = Takedowns::default();
    for _ in 0..2 {
        assert_eq!(desk.check(&mut takedowns, "magpie-shell@1.2.0"), Ok(()));
    }
    assert_eq!(desk.asked.take(), ["It copied."]);
    // Another one tried later is asked about too.
    assert_eq!(desk.check(&mut takedowns, "npm:@corvid/crow@2.0.0"), Ok(()));
    assert_eq!(desk.asked.take(), ["It asked for passwords."]);
    assert_eq!(desk.left.get(), 0);
}

#[test]
fn a_shell_the_user_leaves_is_asked_about_when_it_runs_again() {
    let desk = Desk::new(Ok(INDEX), Settled::Agreed);
    let mut takedowns = Takedowns::default();
    for left in 1..=2 {
        assert_eq!(desk.check(&mut takedowns, "magpie-shell"), Ok(()));
        assert_eq!(desk.left.get(), left);
    }
}

#[test]
fn a_shell_still_in_the_gallery_or_never_in_it_says_nothing() {
    let desk = Desk::new(Ok(INDEX), Settled::Declined);
    for spec in ["harbor-shell@2.4.0", "my-shell"] {
        assert_eq!(desk.check(&mut Takedowns::default(), spec), Ok(()));
    }
    assert!(desk.asked.take().is_empty());
}

#[test]
fn a_shell_not_from_npm_asks_the_site_nothing() {
    let desk = Desk::new(Ok(INDEX), Settled::Declined);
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
        Desk::new(Err("no network"), Settled::Declined).check(&mut takedowns, "magpie-shell"),
        Err("cannot read the shell gallery: no network".to_string())
    );
    assert!(Desk::new(Ok("<html>"), Settled::Declined)
        .check(&mut takedowns, "magpie-shell")
        .unwrap_err()
        .starts_with("the shell gallery's answer cannot be read: "));
}

#[test]
fn a_user_who_could_not_be_asked_is_asked_next_time() {
    let mut takedowns = Takedowns::default();
    assert_eq!(
        Desk::new(Ok(INDEX), Settled::Unanswered).check(&mut takedowns, "magpie-shell"),
        Err("magpie-shell was taken down, and Domicile could not ask you about it".to_string())
    );
    let desk = Desk::new(Ok(INDEX), Settled::Declined);
    assert_eq!(desk.check(&mut takedowns, "magpie-shell"), Ok(()));
    assert_eq!(desk.asked.take().len(), 1);
}

#[test]
fn a_shell_left_before_the_answer_is_asked_about_when_it_runs_again() {
    let mut takedowns = Takedowns::default();
    assert_eq!(
        takedowns.check(
            "magpie-shell",
            &|| Ok(INDEX.as_bytes().to_vec()),
            &|_| Ok(None),
            &|| panic!("nobody agreed to a switch"),
        ),
        Ok(())
    );
    let desk = Desk::new(Ok(INDEX), Settled::Declined);
    assert_eq!(desk.check(&mut takedowns, "magpie-shell"), Ok(()));
    assert_eq!(desk.asked.take().len(), 1);
}

#[test]
fn a_switch_that_failed_says_why() {
    assert_eq!(
        Takedowns::default().check(
            "magpie-shell",
            &|| Ok(INDEX.as_bytes().to_vec()),
            &|_| Ok(Some(Settled::Agreed)),
            &|| Err("the engine is gone".to_string()),
        ),
        Err("the engine is gone".to_string())
    );
}
