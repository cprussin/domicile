//! What a shell argument names: a module, an entry, Domicile's own, or a
//! package.

use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use domicile_control::shell_origin::ShellOrigin;
use domicile_launch::shell_path::{Shell, ShellFiles, ShellPathError};
use domicile_launch::shell_source::{imports_a_package, shell_source, ShellSource};
use domicile_protocol::{ListedSite, Permission, ShellPackage, Site};

const HERE: &str = "/home/me/desk";

fn source(argument: &str, files: &[(&str, &str)]) -> Result<ShellSource, ShellPathError> {
    let files: Vec<(PathBuf, String)> = files
        .iter()
        .map(|(path, text)| (PathBuf::from(path), text.to_string()))
        .collect();
    shell_source(
        argument,
        None,
        Path::new(HERE),
        Some(Path::new("/home/me")),
        &|path| files.iter().any(|(file, _)| file == path).then_some(false),
        &|path| {
            files
                .iter()
                .find(|(file, _)| file == path)
                .map(|(_, text)| text.clone())
                .ok_or_else(|| ErrorKind::NotFound.into())
        },
    )
}

#[test]
fn domicile_s_own_shells_are_named_and_never_built() {
    assert_eq!(
        source("@domicile-desktop/manganese", &[]),
        Ok(ShellSource::Ours("manganese".into()))
    );
}

#[test]
fn a_bundle_is_served_as_it_is() {
    assert_eq!(
        source(
            "./dist/shell.js",
            &[
                (
                    "/home/me/desk/dist/shell.js",
                    r#"import{a}from"./chunk.js?v=1";export{a as Shell}"#
                ),
                ("/home/me/desk/dist/chunk.js", "export const a = 1;"),
            ]
        ),
        Ok(ShellSource::Module(Box::new(Shell {
            files: ShellFiles::Directory,
            package: ShellPackage::unlisted("/home/me/desk/dist/shell.js"),
            origins: Vec::new(),
            root: "/home/me/desk/dist".into(),
            module: "shell.js".into(),
        })))
    );
}

#[test]
fn typescript_is_built() {
    assert_eq!(
        source("domicile.tsx", &[("/home/me/desk/domicile.tsx", "")]),
        Ok(ShellSource::Entry("/home/me/desk/domicile.tsx".into()))
    );
}

#[test]
fn javascript_that_imports_a_package_is_built() {
    assert_eq!(
        source(
            "./entry.js",
            &[(
                "/home/me/desk/entry.js",
                r#"import { runManganese } from "@domicile-desktop/manganese";"#
            )]
        ),
        Ok(ShellSource::Entry("/home/me/desk/entry.js".into()))
    );
}

/// The builder names the missing file. The engine names only the shell.
#[test]
fn javascript_that_imports_a_missing_file_is_built() {
    assert_eq!(
        source(
            "./entry.js",
            &[(
                "/home/me/desk/entry.js",
                r#"import { bar } from "./bar.js"; export const Shell = () => bar;"#
            )]
        ),
        Ok(ShellSource::Entry("/home/me/desk/entry.js".into()))
    );
}

#[test]
fn a_package_or_a_repository_is_installed() {
    assert_eq!(
        source("github:cprussin/my-cool-shell", &[]),
        Ok(ShellSource::Package("github:cprussin/my-cool-shell".into()))
    );
    assert_eq!(
        source("my-cool-shell", &[]),
        Ok(ShellSource::Package("my-cool-shell".into()))
    );
    assert_eq!(
        source("@someone/shell", &[]),
        Ok(ShellSource::Package("@someone/shell".into()))
    );
}

#[test]
fn a_word_that_is_a_file_where_it_was_typed_is_the_file() {
    assert_eq!(
        source(
            "shell.js",
            &[("/home/me/desk/shell.js", "export const Shell = () => {};")]
        ),
        Ok(ShellSource::Module(Box::new(Shell {
            files: ShellFiles::Directory,
            package: ShellPackage::unlisted("/home/me/desk/shell.js"),
            origins: Vec::new(),
            root: "/home/me/desk".into(),
            module: "shell.js".into(),
        })))
    );
}

#[test]
fn a_packaged_desktop_s_module_is_its_own() {
    // The wrapper hands over the module and passes its name, so the name is
    // never a package.
    assert_eq!(
        shell_source(
            "manganese",
            Some("/nix/store/x-page/shell.js"),
            Path::new(HERE),
            None,
            &|path| (path == Path::new("/nix/store/x-page/shell.js")).then_some(false),
            &|path| (path == Path::new("/nix/store/x-page/shell.js"))
                .then(String::new)
                .ok_or_else(|| ErrorKind::NotFound.into()),
        ),
        Ok(ShellSource::Module(Box::new(Shell {
            files: ShellFiles::Directory,
            package: ShellPackage::unlisted("/nix/store/x-page/shell.js"),
            origins: Vec::new(),
            root: "/nix/store/x-page".into(),
            module: "shell.js".into(),
        })))
    );
}

#[test]
fn only_a_bare_specifier_is_a_package_import() {
    assert!(imports_a_package(r#"import x from "zod";"#));
    assert!(imports_a_package("import 'react';"));
    assert!(imports_a_package(r#"const m = await import("date-fns");"#));
    assert!(!imports_a_package(
        r#"import x from "./x.js"; import y from "/y.js";"#
    ));
    assert!(!imports_a_package(r#"import x from "https://esm.sh/zod";"#));
    assert!(!imports_a_package("export const importance = 1;"));
}

/// From manganese's bundle, which a checkout has no builder to rebuild.
#[test]
fn a_keyword_inside_a_longer_word_is_no_import() {
    assert!(!imports_a_package(
        r#"const s = {"--restack-from":e.from,"--restack-to":e.to};"#
    ));
    assert!(imports_a_package(r#"import{a}from"zod";"#));
}

/// mecattaf's prebuilt shell, refused where there was no builder (#2169).
#[test]
fn text_that_reads_like_an_import_is_no_import() {
    assert!(!imports_a_package(
        r#"export const Shell = root => { root.textContent = "Turn on notifications from 'fixture'"; };"#
    ));
    assert!(!imports_a_package("const s = `import 'react'`;"));
    assert!(!imports_a_package(
        "// import x from 'zod';\n/* import('zod') */"
    ));
}

#[test]
fn a_re_export_of_a_package_is_a_package_import() {
    assert!(imports_a_package(r#"export * from "zod";"#));
    assert!(imports_a_package(r#"export { a } from "zod";"#));
    assert!(!imports_a_package(r#"export { a } from "./a.js";"#));
}

#[test]
fn only_a_literal_dynamic_import_names_a_package() {
    assert!(imports_a_package("import(`zod`);"));
    assert!(!imports_a_package(r#"import("./chunk.js");"#));
    assert!(!imports_a_package(
        "import(new URL('x', import.meta.url).href);"
    ));
}

#[test]
fn javascript_its_package_json_names_as_the_shell_is_served_as_it_is() {
    // `"domicile": { "shell": ... }` says the module is prebuilt, so it is
    // never scanned or built (#2468).
    assert_eq!(
        source(
            "./dist/shell.js",
            &[
                (
                    "/home/me/desk/package.json",
                    r#"{"domicile":{"shell":"./dist/shell.js"}}"#
                ),
                (
                    "/home/me/desk/dist/shell.js",
                    r#"import x from "zod"; export const Shell = x;"#
                ),
            ]
        ),
        Ok(ShellSource::Module(Box::new(Shell {
            files: ShellFiles::Directory,
            package: ShellPackage::unlisted("/home/me/desk"),
            origins: Vec::new(),
            root: "/home/me/desk/dist".into(),
            module: "shell.js".into(),
        })))
    );
}

#[test]
fn a_named_module_reached_through_a_parent_is_served_as_it_is() {
    assert_eq!(
        source(
            "../other/dist/shell.js",
            &[
                (
                    "/home/me/desk/../other/package.json",
                    r#"{"domicile":{"shell":"dist/shell.js"}}"#
                ),
                (
                    "/home/me/other/package.json",
                    r#"{"domicile":{"shell":"dist/shell.js"}}"#
                ),
                (
                    "/home/me/desk/../other/dist/shell.js",
                    r#"import x from "zod"; export const Shell = x;"#
                ),
            ]
        ),
        Ok(ShellSource::Module(Box::new(Shell {
            files: ShellFiles::Directory,
            package: ShellPackage::unlisted("/home/me/other"),
            origins: Vec::new(),
            root: "/home/me/desk/../other/dist".into(),
            module: "shell.js".into(),
        })))
    );
}

#[test]
fn a_directory_s_named_module_is_never_built() {
    // `dist/package.json` is nearer the module, and names no shell.
    let files = [
        (
            "/home/me/desk/package.json",
            r#"{"domicile":{"origins":["https://api.example.com"],"shell":"dist/shell.js"}}"#,
        ),
        ("/home/me/desk/dist/package.json", r#"{"type":"module"}"#),
        ("/home/me/desk/dist/shell.js", r#"import x from "zod";"#),
    ];
    assert_eq!(
        shell_source(
            "./desk",
            None,
            Path::new("/home/me"),
            None,
            &|path| match path.to_str() {
                Some("/home/me/desk") => Some(true),
                _ => files
                    .iter()
                    .any(|(file, _)| Path::new(file) == path)
                    .then_some(false),
            },
            &|path| {
                files
                    .iter()
                    .find(|(file, _)| Path::new(file) == path)
                    .map(|(_, text)| text.to_string())
                    .ok_or_else(|| ErrorKind::NotFound.into())
            },
        ),
        Ok(ShellSource::Module(Box::new(Shell {
            files: ShellFiles::Directory,
            package: ShellPackage::unlisted("/home/me/desk"),
            origins: vec![
                ShellOrigin::try_from("https://api.example.com".to_string()).expect("an origin")
            ],
            root: "/home/me/desk/dist".into(),
            module: "shell.js".into(),
        })))
    );
}

#[test]
fn a_module_loads_from_the_origins_of_the_nearest_package_json() {
    let nearest = |named: &str, files: &[(&str, &str)]| {
        let Ok(ShellSource::Module(shell)) = source(named, files) else {
            panic!("{named} is a module");
        };
        shell.origins
    };
    let module = "export const Shell = () => {};";
    let origins = r#"{"domicile":{"origins":["https://api.example.com"]}}"#;
    let named =
        vec![ShellOrigin::try_from("https://api.example.com".to_string()).expect("an origin")];
    assert_eq!(
        nearest(
            "./dist/shell.js",
            &[
                ("/home/me/desk/package.json", origins),
                ("/home/me/desk/dist/shell.js", module),
            ],
        ),
        named
    );
    // The nearest speaks for the module, whatever is above it.
    assert_eq!(
        nearest(
            "./shell/shell.js",
            &[
                ("/home/me/desk/package.json", origins),
                ("/home/me/desk/shell/package.json", "{}"),
                ("/home/me/desk/shell/shell.js", module),
            ],
        ),
        Vec::new()
    );
    // `..` leaves the directory before it.
    assert_eq!(
        nearest(
            "../other/shell.js",
            &[
                ("/home/me/desk/package.json", origins),
                ("/home/me/desk/../other/shell.js", module),
            ],
        ),
        Vec::new()
    );
}

#[test]
fn a_shell_naming_what_is_not_an_origin_is_refused() {
    let refused = source(
        "./shell.js",
        &[
            (
                "/home/me/desk/package.json",
                r#"{"domicile":{"origins":["https://*.example.com"]}}"#,
            ),
            ("/home/me/desk/shell.js", "export const Shell = () => {};"),
        ],
    );
    assert!(
        matches!(&refused, Err(ShellPathError::Manifest { why, .. })
            if why.contains("https://*.example.com")),
        "{refused:?}"
    );
}

/// Agreeing to one is not agreeing to the next, such as another download.
#[test]
fn modules_of_no_shell_s_package_are_each_their_own() {
    let spec = |argument: &str, manifest: &str| {
        let files = [
            ("/home/me/desk/one.js", "export const Shell = 1;"),
            ("/home/me/desk/two.js", "export const Shell = 2;"),
            ("/home/me/desk/package.json", manifest),
        ];
        let Ok(ShellSource::Module(shell)) = source(argument, &files) else {
            panic!("{argument} is a module");
        };
        shell.package.spec
    };
    let stray = r#"{"dependencies":{"zod":"4"}}"#;
    assert_eq!(spec("./one.js", stray), "/home/me/desk/one.js");
    assert_eq!(spec("./two.js", stray), "/home/me/desk/two.js");
    assert_eq!(
        spec("./two.js", r#"{"domicile":{"shell":"one.js"}}"#),
        "/home/me/desk"
    );
}

#[test]
fn a_module_has_the_permissions_the_nearest_package_json_lists() {
    let package = |files: &[(&str, &str)]| {
        let Ok(ShellSource::Module(shell)) = source("./dist/shell.js", files) else {
            panic!("./dist/shell.js is a module");
        };
        shell.package
    };
    let module = ("/home/me/desk/dist/shell.js", "export const Shell = 1;");
    let listing = |text| ("/home/me/desk/package.json", text);
    let of_the_desk = |permissions| ShellPackage {
        spec: "/home/me/desk".to_string(),
        name: None,
        bundled: false,
        permissions,
        sites: Vec::new(),
        publisher: None,
        reasons: Default::default(),
    };
    assert_eq!(
        package(&[
            module,
            listing(r#"{"domicile":{"permissions":["sound","keep-awake"]}}"#)
        ]),
        of_the_desk(Some(vec![Permission::Sound, Permission::KeepAwake]))
    );
    assert_eq!(
        package(&[module, listing(r#"{"domicile":{"permissions":[]}}"#)]),
        of_the_desk(Some(Vec::new()))
    );
    assert_eq!(
        package(&[
            module,
            listing(
                r#"{"domicile":{
                    "permissions":["screen"],
                    "reasons":{"screen":"For the Record button"}
                }}"#
            )
        ]),
        ShellPackage {
            reasons: [(Permission::Screen, "For the Record button".to_string())].into(),
            ..of_the_desk(Some(vec![Permission::Screen]))
        }
    );
    let site = |reason: Option<&str>| ListedSite {
        site: Site::try_from("https://mail.example.com".to_string()).expect("a site"),
        reason: reason.map(str::to_string),
    };
    assert_eq!(
        package(&[
            module,
            listing(
                r#"{"domicile":{
                    "permissions":[],
                    "sites":{"https://mail.example.com":{
                        "reason":"For the unread count"
                    }}
                }}"#
            )
        ]),
        ShellPackage {
            sites: vec![site(Some("For the unread count"))],
            ..of_the_desk(Some(Vec::new()))
        }
    );
    assert_eq!(
        package(&[module, listing(r#"{"domicile":{}}"#)]),
        of_the_desk(None)
    );
    assert_eq!(
        package(&[module, listing(r#"{"domicile":{},"name":"harbor"}"#)]),
        ShellPackage {
            name: Some("harbor".to_string()),
            ..of_the_desk(None)
        }
    );
    // The engine is started with the name, and an argument can't hold a NUL.
    assert_eq!(
        package(&[
            module,
            listing(r#"{"domicile":{},"name":"har\u0000bor\n"}"#)
        ]),
        ShellPackage {
            name: Some("harbor".to_string()),
            ..of_the_desk(None)
        }
    );
    // With no package.json, the shell is its own file.
    assert_eq!(
        package(&[module]),
        ShellPackage::unlisted("/home/me/desk/dist/shell.js")
    );
}

#[test]
fn a_package_json_that_lists_a_site_wrongly_is_refused() {
    for sites in [
        r#"{"https://*.example.com":{}}"#,
        r#"{"https://mail.example.com":{"permissions":["screen"]}}"#,
        r#"["https://mail.example.com"]"#,
    ] {
        let refused = source(
            "./shell.js",
            &[
                (
                    "/home/me/desk/package.json",
                    &format!(r#"{{"domicile":{{"sites":{sites}}}}}"#),
                ),
                ("/home/me/desk/shell.js", "export const Shell = () => {};"),
            ],
        );
        assert!(
            matches!(&refused, Err(ShellPathError::Manifest { .. })),
            "{sites}: {refused:?}"
        );
    }
}

#[test]
fn a_package_json_listing_what_is_not_a_permission_is_refused_with_why() {
    let refused = source(
        "./shell.js",
        &[
            (
                "/home/me/desk/package.json",
                r#"{"domicile":{"permissions":["everything"]}}"#,
            ),
            ("/home/me/desk/shell.js", "export const Shell = () => {};"),
        ],
    );
    assert!(
        matches!(&refused, Err(ShellPathError::Manifest { why, .. })
            if why.contains("`everything`")),
        "{refused:?}"
    );
}

#[test]
fn a_list_that_is_null_is_refused() {
    // No list allows everything, so a slip must not read as none.
    let refused = source(
        "./shell.js",
        &[
            (
                "/home/me/desk/package.json",
                r#"{"domicile":{"permissions":null}}"#,
            ),
            ("/home/me/desk/shell.js", "export const Shell = () => {};"),
        ],
    );
    assert!(
        matches!(&refused, Err(ShellPathError::Manifest { .. })),
        "{refused:?}"
    );
}

#[test]
fn a_package_json_that_cannot_be_read_is_refused() {
    // Taken for no file, it would allow the shell everything.
    let refused = shell_source(
        "./shell.js",
        None,
        Path::new(HERE),
        None,
        &|path| (path == Path::new("/home/me/desk/shell.js")).then_some(false),
        &|path| match path.to_str() {
            Some("/home/me/desk/package.json") => Err(ErrorKind::PermissionDenied.into()),
            Some("/home/me/desk/shell.js") => Ok("export const Shell = () => {};".into()),
            _ => Err(ErrorKind::NotFound.into()),
        },
    );
    assert!(
        matches!(&refused, Err(ShellPathError::Manifest { file, .. })
            if file == "/home/me/desk/package.json"),
        "{refused:?}"
    );
}

#[test]
fn a_package_json_with_other_domicile_fields_names_no_shell() {
    assert_eq!(
        source(
            "./entry.js",
            &[
                ("/home/me/desk/package.json", r#"{"domicile":{"other":1}}"#),
                ("/home/me/desk/entry.js", r#"import x from "zod";"#),
            ]
        ),
        Ok(ShellSource::Entry("/home/me/desk/entry.js".into()))
    );
}

#[test]
fn a_package_json_naming_another_module_leaves_the_scan_to_decide() {
    assert_eq!(
        source(
            "./src/entry.js",
            &[
                (
                    "/home/me/desk/package.json",
                    r#"{"domicile":{"shell":"dist/shell.js"}}"#
                ),
                ("/home/me/desk/src/entry.js", r#"import x from "zod";"#),
            ]
        ),
        Ok(ShellSource::Entry("/home/me/desk/src/entry.js".into()))
    );
}

/// What a minified Vite bundle holds (#2468).
#[test]
fn import_meta_and_keywords_in_strings_are_no_import() {
    assert!(!imports_a_package(
        r#"const u=new URL("a.wasm",import.meta.url),s="export default x",t='import y from "z"';export{u as Shell};"#
    ));
}

#[test]
fn javascript_the_browser_cannot_parse_is_built() {
    assert_eq!(
        source(
            "./entry.js",
            &[(
                "/home/me/desk/entry.js",
                "export const Shell = () => <div />;"
            )]
        ),
        Ok(ShellSource::Entry("/home/me/desk/entry.js".into()))
    );
}
