//! The desktops the assistant writes, as files.

use std::fs;

use domicile_assistant::desktops::{Desktops, Mistake};
use tempfile::TempDir;

fn desktops() -> (TempDir, Desktops) {
    let home = tempfile::tempdir().expect("a directory");
    let desktops = Desktops::at(
        home.path().join("desktops"),
        home.path().join("answers.json"),
    );
    (home, desktops)
}

fn files(files: &[(&str, &str)]) -> Vec<(String, String)> {
    files
        .iter()
        .map(|(path, text)| (path.to_string(), text.to_string()))
        .collect()
}

fn one_file() -> Vec<(String, String)> {
    files(&[("src/index.tsx", "export const Shell = () => {};")])
}

#[test]
fn a_written_desktop_is_listed_and_read_back() {
    let (_home, desktops) = desktops();
    assert_eq!(desktops.list().unwrap(), Vec::<String>::new());

    desktops.write("rainy-library", None, &one_file()).unwrap();
    desktops
        .write(
            "rainy-library",
            None,
            &files(&[("src/bar/clock.css", "a{}")]),
        )
        .unwrap();

    assert_eq!(desktops.list().unwrap(), ["rainy-library"]);
    assert_eq!(
        desktops.read("rainy-library").unwrap(),
        files(&[
            ("src/bar/clock.css", "a{}"),
            ("src/index.tsx", "export const Shell = () => {};"),
        ])
    );
}

#[test]
fn its_package_lists_what_it_may_use_and_reaches_nothing_else() {
    let (home, desktops) = desktops();
    let sound = ["sound".to_string()];
    desktops.write("harbor", Some(&sound), &one_file()).unwrap();

    let read = || -> serde_json::Value {
        let package = home.path().join("desktops/harbor/package.json");
        serde_json::from_str(&fs::read_to_string(package).unwrap()).unwrap()
    };
    let package = read();
    assert_eq!(
        package["domicile"],
        serde_json::json!({"permissions": ["sound"], "installs": false, "outside": false})
    );

    desktops.write("harbor", None, &one_file()).unwrap();
    assert_eq!(read(), package, "a write that lists none keeps them");
}

#[test]
fn a_permission_that_reaches_what_is_private_is_refused() {
    let (_home, desktops) = desktops();
    for permission in ["files", "programs", "screen", "search-files", "nonsense"] {
        assert_eq!(
            desktops.write("harbor", Some(&[permission.to_string()]), &one_file()),
            Err(Mistake::Permission(permission.to_string()))
        );
    }
    assert_eq!(desktops.list().unwrap(), Vec::<String>::new());
}

#[test]
fn only_a_plain_name_names_a_desktop() {
    let (_home, desktops) = desktops();
    let long = "a".repeat(41);
    for name in ["", ".", "..", "../x", "/x", "A", "a b", "-a", long.as_str()] {
        assert_eq!(
            desktops.write(name, None, &one_file()),
            Err(Mistake::Name(name.to_string())),
            "{name:?}"
        );
        assert_eq!(desktops.read(name), Err(Mistake::Name(name.to_string())));
    }
}

/// A `src/package.json` would give the desktop permissions, and a
/// `postcss.config.ts` would run as it builds.
#[test]
fn only_sources_under_src_are_written() {
    let (_home, desktops) = desktops();
    for path in [
        "package.json",
        "vite.config.ts",
        "src/package.json",
        "src/postcss.config.ts",
        "src/.postcssrc",
        "src/../index.ts",
        "/src/index.ts",
        "src//index.ts",
        "src/index",
        "src",
        "src/run.sh",
    ] {
        let mut with_it = one_file();
        with_it.extend(files(&[(path, "x")]));
        assert_eq!(
            desktops.write("harbor", None, &with_it),
            Err(Mistake::Path(path.to_string())),
        );
    }
    assert_eq!(
        desktops.list().unwrap(),
        Vec::<String>::new(),
        "none of a refused write is kept"
    );
}

#[test]
fn a_new_desktop_needs_its_entry() {
    let (_home, desktops) = desktops();
    assert_eq!(
        desktops.write("harbor", None, &files(&[("src/a.css", "a{}")])),
        Err(Mistake::NoEntry)
    );
}

#[test]
fn a_huge_file_is_refused() {
    let (_home, desktops) = desktops();
    let huge = "x".repeat(300_000);
    assert_eq!(
        desktops.write("harbor", None, &files(&[("src/index.tsx", &huge)])),
        Err(Mistake::TooLong("src/index.tsx".into()))
    );
}

#[test]
fn a_change_replaces_the_one_place_it_names() {
    let (_home, desktops) = desktops();
    desktops
        .write(
            "harbor",
            None,
            &files(&[("src/index.tsx", "red, red, blue")]),
        )
        .unwrap();
    let change = |find: &str| desktops.change("harbor", "src/index.tsx", find, "teal");

    assert_eq!(change("red"), Err(Mistake::Finds(2)));
    assert_eq!(change("pink"), Err(Mistake::Finds(0)));
    assert_eq!(change(""), Err(Mistake::Finds(0)));
    change("blue").unwrap();

    assert_eq!(
        desktops.read("harbor").unwrap(),
        files(&[("src/index.tsx", "red, red, teal")])
    );
    assert_eq!(
        desktops.change("harbor", "src/gone.ts", "a", "b"),
        Err(Mistake::NoFile("src/gone.ts".into()))
    );
    assert_eq!(
        desktops.change("gone", "src/index.tsx", "a", "b"),
        Err(Mistake::NoDesktop("gone".into()))
    );
}

/// The user may have given it more than the assistant can, which would make
/// the assistant's code as powerful.
#[test]
fn a_desktop_whose_package_the_user_changed_is_left_alone() {
    let (home, desktops) = desktops();
    desktops.write("harbor", None, &one_file()).unwrap();
    let package = home.path().join("desktops/harbor/package.json");
    fs::write(&package, r#"{"domicile":{"permissions":["files"]}}"#).unwrap();

    let theirs = Mistake::Theirs("harbor".into());
    assert_eq!(
        desktops.write("harbor", None, &one_file()),
        Err(theirs.clone())
    );
    assert_eq!(
        desktops.change("harbor", "src/index.tsx", "Shell", "x"),
        Err(theirs.clone())
    );
    assert_eq!(desktops.project("harbor"), Err(theirs));
}

#[test]
fn a_link_out_of_a_desktop_is_not_followed() {
    let (home, desktops) = desktops();
    desktops.write("harbor", None, &one_file()).unwrap();
    let outside = home.path().join("outside");
    fs::create_dir(&outside).unwrap();
    fs::write(outside.join("a.css"), "private").unwrap();
    let source = home.path().join("desktops/harbor/src");
    std::os::unix::fs::symlink(&outside, source.join("out")).unwrap();
    std::os::unix::fs::symlink(outside.join("a.css"), source.join("a.css")).unwrap();

    assert_eq!(desktops.read("harbor").unwrap(), one_file());
    for path in ["src/out/a.css", "src/a.css"] {
        assert_eq!(
            desktops.write("harbor", None, &files(&[(path, "x")])),
            Err(Mistake::Path(path.into()))
        );
        assert_eq!(
            desktops.change("harbor", path, "private", "x"),
            Err(Mistake::Path(path.into()))
        );
    }
    assert_eq!(
        fs::read_to_string(outside.join("a.css")).unwrap(),
        "private"
    );
}

#[test]
fn a_desktop_goes_back_to_an_earlier_version_whole() {
    let (_home, desktops) = desktops();
    desktops
        .write("harbor", Some(&["apps".into()]), &one_file())
        .unwrap();
    let before = desktops.version("harbor").unwrap();
    desktops
        .write(
            "harbor",
            Some(&["apps".into(), "sound".into()]),
            &files(&[("src/index.tsx", "louder"), ("src/horn.ts", "toot")]),
        )
        .unwrap();
    assert_ne!(desktops.version("harbor").unwrap(), before);

    desktops.put_back("harbor", &before).unwrap();

    assert_eq!(desktops.version("harbor").unwrap(), before);
    assert_eq!(desktops.read("harbor").unwrap(), one_file());
}
