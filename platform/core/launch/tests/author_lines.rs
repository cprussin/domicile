//! Naming a position in a built shell by the line its author wrote.

use std::fs;
use std::path::Path;

use domicile_launch::author_lines::AuthorLines;

/// `src/App.tsx`, as a bundler builds it: line 1 of `shell.js` is all of it.
///
/// ```ts
/// // The desktop.
/// const grab = (thing: { grabb?: () => void }) => {
///   thing.grabb!();
/// };
///
/// export const Shell = () => {
///   grab({});
/// };
/// ```
const MAPPINGS: &str =
    "AACA,IAAM,EAAO,CAAC,IAAkC,CAC9C,EAAM,MAAO,GAGF,EAAQ,IAAM,CACzB,EAAK,CAAC,CAAC";

/// A shell's project, built into its `dist`.
fn built(map: &str) -> tempfile::TempDir {
    let project = tempfile::tempdir().expect("a folder");
    fs::create_dir(project.path().join("dist")).expect("a dist");
    fs::write(project.path().join("dist/shell.js.map"), map).expect("a map");
    project
}

fn mapped() -> tempfile::TempDir {
    built(&format!(
        r#"{{"version":3,"sources":["../src/App.tsx"],"names":[],"mappings":"{MAPPINGS}"}}"#
    ))
}

fn named(text: &str, project: &Path) -> String {
    AuthorLines::default().named(text, &project.join("dist"))
}

#[test]
fn each_frame_of_a_stack_names_the_authors_line() {
    let project = mapped();
    let app = project.path().join("src/App.tsx");
    let app = app.display();
    assert_eq!(
        named(
            "TypeError: b.grabb is not a function\n    \
             at o (domicile://shell/shell.js:1:15)\n    \
             at r (domicile://shell/shell.js:1:31)",
            project.path()
        ),
        format!(
            "TypeError: b.grabb is not a function\n    \
             at o ({app}:3:9)\n    \
             at r ({app}:7:3)"
        )
    );
}

#[test]
fn a_console_lines_source_is_the_authors_line_alone() {
    // The engine writes the built line again after it, which would read as the
    // author's.
    let project = mapped();
    let app = project.path().join("src/App.tsx");
    assert_eq!(
        named(
            "\"Uncaught TypeError: b.grabb is not a function\", \
             source: domicile://shell/shell.js:1:15 (1)",
            project.path()
        ),
        format!(
            "\"Uncaught TypeError: b.grabb is not a function\", source: {}:3:9",
            app.display()
        )
    );
}

#[test]
fn a_shell_at_an_address_of_its_own_is_named_too() {
    let project = mapped();
    assert!(named("domicile://shell-abc/shell.js:1:15", project.path()).ends_with("App.tsx:3:9"));
}

#[test]
fn what_has_no_map_stays_as_it_was() {
    let project = mapped();
    for said in [
        "at o (domicile://shell/other.js:1:15)",
        // Not a line the map has.
        "at o (domicile://shell/shell.js:9:15)",
        "\"no layout\", source: domicile://shell/shell.js (30)",
        "at o (https://example.com/shell.js:1:15)",
        "the shell module at domicile://shell/shell.js did not load",
        "domicile://shell/",
        "domicile://shell/shell.js:99999999999999999999:1",
    ] {
        assert_eq!(named(said, project.path()), said);
    }
}

#[test]
fn no_map_is_read_outside_the_shells_folder() {
    // A page chooses what its console says.
    let project = mapped();
    fs::rename(
        project.path().join("dist/shell.js.map"),
        project.path().join("shell.js.map"),
    )
    .expect("moved");
    let said = "domicile://shell/../shell.js:1:15";
    assert_eq!(named(said, project.path()), said);
}

#[test]
fn a_map_that_does_not_parse_names_nothing() {
    for map in [
        "no",
        r#"{"version":3,"sources":["a.ts"],"mappings":"!!"}"#,
        r#"{"version":3,"sources":[],"mappings":"AAAA"}"#,
        r#"{"version":3,"sources":["a.ts"],"mappings":"gggggggggggggggggggggggggggg"}"#,
    ] {
        let project = built(map);
        let said = "domicile://shell/shell.js:1:15";
        assert_eq!(named(said, project.path()), said, "{map}");
    }
}

#[test]
fn a_new_build_is_read_again() {
    let project = mapped();
    let mut lines = AuthorLines::default();
    let (said, root) = ("domicile://shell/shell.js:1:1", project.path().join("dist"));
    assert!(lines.named(said, &root).ends_with("App.tsx:2:1"));
    fs::write(
        root.join("shell.js.map"),
        r#"{"version":3,"sources":["../src/Desk.tsx"],"mappings":"AACA,CAAA"}"#,
    )
    .expect("a new map");
    assert!(lines.named(said, &root).ends_with("Desk.tsx:2:1"));
}
