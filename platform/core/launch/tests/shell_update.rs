//! What `domicile update-shell` prints, as its mockup has it.

use std::path::PathBuf;

use domicile_launch::paint::Paint;
use domicile_launch::shell_update::{
    answer, current, installed, listing, question, review, switched, updatable, Answer, Count,
    Current, FileCounts, Installed, Listed, PackageChange, PublisherChange, Update, Waiting,
};
use domicile_protocol::ShellPublisher;

fn update() -> Update {
    Update {
        changes: PathBuf::from("/c/changes.diff"),
        files: FileCounts {
            packages: Count {
                added: 2208,
                changed: 31,
                removed: 140,
            },
            shell: Count {
                added: 412,
                changed: 6,
                removed: 97,
            },
        },
        from: "2.3.1".into(),
        name: "harbor-shell".into(),
        packages: vec![
            PackageChange {
                from: vec![],
                name: "chart-lite".into(),
                to: vec!["1.6.2".into()],
            },
            PackageChange {
                from: vec!["10.29.1".into()],
                name: "preact".into(),
                to: vec!["10.29.4".into()],
            },
            PackageChange {
                from: vec!["1.0.0".into(), "2.0.0".into()],
                name: "tiny-ui".into(),
                to: vec![],
            },
        ],
        published: Some("December 12, 10 days ago".into()),
        publisher: Some(PublisherChange::Same {
            to: "https://github.com/harborline/harbor-shell".into(),
        }),
        spec: "harbor-shell".into(),
        to: "2.4.0".into(),
        unreadable: vec!["harbor-shell/dist/shell.js".into(), "logo/logo.png".into()],
        waiting: None,
    }
}

fn waiting() -> Option<Waiting> {
    Some(Waiting {
        age: "a day old".into(),
        version: "2.5.0".into(),
    })
}

#[test]
fn an_update_is_shown_with_what_changed() {
    assert_eq!(
        review(Paint::PLAIN, &update(), None),
        "\
harbor-shell  2.3.1 → 2.4.0
Published December 12, 10 days ago
By github.com/harborline/harbor-shell, like 2.3.1

Packages inside
  + chart-lite 1.6.2
  ~ preact 10.29.1 → 10.29.4
  - tiny-ui 1.0.0, 2.0.0

Files
  harbor-shell   6 changed, +412 −97
  Its packages  31 changed, +2,208 −140
  dist/shell.js is minified, so its changes can't be read.
  logo/logo.png isn't text, so its changes can't be read.
"
    );
}

#[test]
fn an_update_from_github_has_no_date_and_only_what_changed() {
    let update = Update {
        files: FileCounts {
            packages: Count::default(),
            shell: Count {
                added: 61,
                changed: 4,
                removed: 12,
            },
        },
        from: "3b90d14".into(),
        name: "my-shell".into(),
        packages: vec![],
        published: None,
        publisher: None,
        spec: "github:me/my-shell".into(),
        to: "8c1f0ae".into(),
        unreadable: vec![],
        ..update()
    };
    assert_eq!(
        review(Paint::PLAIN, &update, None),
        "\
github:me/my-shell  3b90d14 → 8c1f0ae

Files
  my-shell  4 changed, +61 −12
"
    );
}

#[test]
fn a_long_list_of_files_nobody_can_read_is_cut() {
    let update = Update {
        unreadable: (0..8).map(|n| format!("harbor-shell/{n}.js")).collect(),
        ..update()
    };
    let shown = review(Paint::PLAIN, &update, None);
    assert_eq!(shown.matches("is minified").count(), 5);
    assert!(
        shown.ends_with("\n  3 more files can't be read either.\n"),
        "{shown}"
    );
}

#[test]
fn a_newer_version_the_user_waits_for_is_named() {
    let update = Update {
        waiting: waiting(),
        ..update()
    };
    let shown = review(Paint::PLAIN, &update, Some(7));
    assert!(
        shown.contains(
            "like 2.3.1\n2.5.0 is a day old. Your min_release_age is 7 days.\n\nPackages"
        ),
        "{shown}"
    );
}

#[test]
fn a_shell_with_nothing_to_update_to_is_up_to_date() {
    let shell = Current {
        spec: "harbor-shell".into(),
        version: "2.4.0".into(),
        waiting: waiting(),
    };
    assert_eq!(
        current(Paint::PLAIN, &shell, Some(1)),
        "harbor-shell  2.4.0 is up to date.\n\
         2.5.0 is a day old. Your min_release_age is 1 day.\n"
    );
}

#[test]
fn only_a_yes_switches() {
    assert_eq!(
        question(Paint::PLAIN, &update()),
        "Switch to 2.4.0? [y/N, d shows the changes] "
    );
    for yes in ["y\n", "Y", "yes\n"] {
        assert_eq!(answer(&update(), yes), Answer::Switch, "{yes}");
    }
    assert_eq!(answer(&update(), "d\n"), Answer::Show);
    // An empty line, and the end of the input.
    for no in ["n\n", "\n", "", "yep\n"] {
        assert_eq!(answer(&update(), no), Answer::Keep, "{no}");
    }
}

fn update_by(publisher: PublisherChange) -> Update {
    Update {
        files: FileCounts {
            packages: Count::default(),
            shell: Count {
                added: 3,
                changed: 1,
                removed: 1,
            },
        },
        from: "2.4.0".into(),
        packages: vec![],
        publisher: Some(publisher),
        to: "2.4.10".into(),
        unreadable: vec![],
        ..update()
    }
}

fn by_another_project() -> Update {
    update_by(PublisherChange::Other {
        from: "https://github.com/harborline/harbor-shell".into(),
        to: "https://github.com/harbor1ine/harbor-shell".into(),
    })
}

fn by_nobody_known() -> Update {
    update_by(PublisherChange::Lost {
        from: "https://github.com/harborline/harbor-shell".into(),
    })
}

#[test]
fn an_update_from_another_project_says_so_first() {
    assert_eq!(
        review(Paint::PLAIN, &by_another_project(), None),
        "\
harbor-shell  2.4.0 → 2.4.10
Published December 12, 10 days ago

A different project published 2.4.10.
  2.4.0   github.com/harborline/harbor-shell
  2.4.10  github.com/harbor1ine/harbor-shell
  Someone may have taken over the author's account. Ask the author
  before you switch.

Files
  harbor-shell  1 changed, +3 −1
"
    );
}

#[test]
fn an_update_nobody_signed_says_who_signed_the_last() {
    assert!(review(Paint::PLAIN, &by_nobody_known(), None).contains(
        "
Nobody can tell who published 2.4.10.
  2.4.0 came from github.com/harborline/harbor-shell.
  The author may have published this one by hand, or someone may have
  taken over their account. Ask the author before you switch.
"
    ));
}

#[test]
fn an_update_says_what_is_known_of_who_published_it() {
    let found = update_by(PublisherChange::Found {
        to: "https://gitlab.com/harborline/harbor-shell".into(),
    });
    assert!(review(Paint::PLAIN, &found, None).contains(
        "\nBy gitlab.com/harborline/harbor-shell. Domicile doesn't know who published 2.4.0.\n"
    ));
    assert!(
        review(Paint::PLAIN, &update_by(PublisherChange::Unknown), None)
            .contains("\nNobody can tell who published 2.4.10, or 2.4.0.\n")
    );
}

#[test]
fn an_update_that_may_not_be_the_authors_takes_the_shells_name() {
    for update in [by_another_project(), by_nobody_known()] {
        assert_eq!(
            question(Paint::PLAIN, &update),
            "To switch anyway, type harbor-shell. [Enter keeps 2.4.0, d shows the changes] "
        );
        assert_eq!(answer(&update, "harbor-shell\n"), Answer::Switch);
        assert_eq!(answer(&update, "d\n"), Answer::Show);
        for no in ["y\n", "yes\n", "\n", "", "harbor\n"] {
            assert_eq!(answer(&update, no), Answer::Keep, "{no}");
        }
    }
}

#[test]
fn a_switch_says_when_it_starts() {
    assert_eq!(
        switched(Paint::PLAIN, &update()),
        "harbor-shell 2.4.0 starts the next time you log in.\n\
         To use it now: domicile load-shell harbor-shell\n"
    );
}

#[test]
fn a_first_run_says_which_version_it_stays_at() {
    let shell = |published: Option<&str>| Installed {
        name: "harbor-shell".into(),
        published: published.map(str::to_string),
        publisher: None,
        version: "2.3.1".into(),
    };
    assert_eq!(
        installed(Paint::PLAIN, &shell(Some("December 2"))),
        "Installed harbor-shell 2.3.1, published December 2.\n\
         Domicile will keep using 2.3.1 until you run domicile update-shell.\n"
    );
    assert!(installed(Paint::PLAIN, &shell(None)).starts_with("Installed harbor-shell 2.3.1.\n"));
}

#[test]
fn a_first_run_says_who_published_the_shell() {
    let said = |repository: Option<&str>| {
        installed(
            Paint::PLAIN,
            &Installed {
                name: "harbor-shell".into(),
                published: None,
                publisher: Some(ShellPublisher {
                    repository: repository.map(str::to_string),
                }),
                version: "2.3.1".into(),
            },
        )
    };
    assert!(said(Some("https://github.com/harborline/harbor-shell"))
        .contains("2.3.1.\nIt came from github.com/harborline/harbor-shell.\nDomicile"));
    assert!(said(None).contains(
        "2.3.1.\nNobody can tell who published it. Use it only if you trust where you heard of it.\nDomicile"
    ));
}

fn listed(spec: &str, from: &str, to: Option<&str>, why: Option<&str>) -> Listed {
    Listed {
        from: from.into(),
        spec: spec.into(),
        to: to.map(str::to_string),
        why: why.map(str::to_string),
    }
}

#[test]
fn every_shell_is_listed_with_the_version_it_can_update_to() {
    assert_eq!(
        listing(
            Paint::PLAIN,
            &[
                listed("harbor-shell", "2.3.1", Some("2.4.0"), None),
                listed("tiny-bar-shell", "0.9.0", None, None),
                listed(
                    "elm",
                    "1.0.0",
                    None,
                    Some("bun failed:\nerror: no network\n")
                ),
            ]
        ),
        "\
harbor-shell    2.3.1 → 2.4.0
tiny-bar-shell  0.9.0   Up to date
elm             1.0.0   Couldn't check: error: no network

To see what changed: domicile update-shell harbor-shell
"
    );
}

#[test]
fn a_shell_named_at_a_version_is_tried_at_the_newer_one() {
    assert_eq!(
        listing(
            Paint::PLAIN,
            &[listed("@me/oak@1.0.0", "1.0.0", Some("1.1.0"), None)]
        ),
        "@me/oak@1.0.0  1.0.0 → 1.1.0\n\nTo try it: domicile try-shell @me/oak@1.1.0\n"
    );
}

#[test]
fn a_newer_version_that_ran_already_is_not_offered() {
    assert_eq!(
        listing(
            Paint::PLAIN,
            &[
                listed("oak@1.0.0", "1.0.0", Some("1.1.0"), None),
                listed("oak@1.1.0", "1.1.0", None, None)
            ]
        ),
        "oak@1.0.0  1.0.0 → 1.1.0\noak@1.1.0  1.1.0   Up to date\n"
    );
}

#[test]
fn a_list_with_no_updates_offers_none() {
    assert_eq!(
        listing(Paint::PLAIN, &[listed("oak", "1.0.0", None, None)]),
        "oak  1.0.0   Up to date\n"
    );
    assert_eq!(
        listing(Paint::PLAIN, &[]),
        "No shell to update. Shells from npm and GitHub are listed here once you've used them.\n"
    );
}

#[test]
fn a_shell_that_is_no_package_says_how_it_updates() {
    assert_eq!(updatable("harbor-shell@2.5.0"), Ok(()));
    assert_eq!(updatable("@me/shell"), Ok(()));
    assert!(updatable("@domicile-desktop/manganese")
        .unwrap_err()
        .contains("updates with Domicile"));
    for file in ["./shell.tsx", "/home/me/shell.js", "~/shell.js"] {
        assert!(updatable(file).unwrap_err().contains("is a file"), "{file}");
    }
}
