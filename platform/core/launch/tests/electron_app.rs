//! What `domicile open --electron` finds of an installed Electron app.

use std::fs;
use std::os::unix::fs::{symlink, PermissionsExt as _};
use std::path::{Path, PathBuf};

use domicile_launch::electron_app::{
    app_icon, app_name, electron_app, journal_name, script_app, ElectronApp, ElectronError,
};

/// Writes `text` at `path` under `root`, making its directories.
fn write(root: &Path, path: &str, text: &str) -> PathBuf {
    let at = root.join(path);
    fs::create_dir_all(at.parent().expect("a parent")).unwrap();
    fs::write(&at, text).unwrap();
    at
}

/// Writes an executable script.
fn script(root: &Path, path: &str, text: &str) -> PathBuf {
    let at = write(root, path, text);
    fs::set_permissions(&at, fs::Permissions::from_mode(0o755)).unwrap();
    at
}

fn entry(exec: &str) -> String {
    format!("[Desktop Entry]\nType=Application\nName=App\nExec={exec}\n")
}

/// An install as a bundled Electron app ships: its binary beside
/// `resources/app.asar`.
fn bundled(root: &Path) -> PathBuf {
    write(root, "opt/Slack/resources/app.asar", "asar");
    script(root, "opt/Slack/slack", "\x7fELF")
}

fn canonical(path: PathBuf) -> PathBuf {
    fs::canonicalize(path).unwrap()
}

#[test]
fn an_entry_leads_through_its_program_to_resources() {
    let root = tempfile::tempdir().unwrap();
    let slack = bundled(root.path());
    let apps = root.path().join("applications");
    write(
        &apps,
        "slack.desktop",
        &entry(&format!("{} -s %U", slack.display())),
    );

    assert_eq!(
        electron_app("slack.desktop", &[], root.path(), &[apps], None),
        Ok(ElectronApp {
            resources: canonical(root.path().join("opt/Slack/resources")),
            args: vec!["-s".into()],
            command: Some(vec![slack.display().to_string(), "-s".into()]),
        })
    );
}

#[test]
fn an_entry_id_may_leave_out_desktop() {
    let root = tempfile::tempdir().unwrap();
    let slack = bundled(root.path());
    let apps = root.path().join("applications");
    write(&apps, "slack.desktop", &entry(&slack.display().to_string()));

    let found = electron_app("slack", &[], root.path(), &[apps], None).unwrap();

    assert_eq!(
        found.resources,
        canonical(root.path().join("opt/Slack/resources"))
    );
}

#[test]
fn a_bare_program_is_found_on_path() {
    let root = tempfile::tempdir().unwrap();
    bundled(root.path());
    let apps = root.path().join("applications");
    write(&apps, "slack.desktop", &entry("slack %U"));
    let path = root.path().join("opt/Slack");

    let found = electron_app(
        "slack.desktop",
        &[],
        root.path(),
        &[apps],
        Some(path.as_os_str()),
    )
    .unwrap();

    assert_eq!(
        found.resources,
        canonical(root.path().join("opt/Slack/resources"))
    );
    assert_eq!(found.command, Some(vec!["slack".to_string()]));
}

#[test]
fn wrapper_scripts_are_followed_to_the_app_they_run() {
    // As nixpkgs wraps Element: Electron, given the app's asar.
    let root = tempfile::tempdir().unwrap();
    write(root.path(), "element/share/element/app.asar", "asar");
    script(root.path(), "electron/bin/electron", "\x7fELF");
    let unwrapped = script(
        root.path(),
        "element/bin/.element-desktop-wrapped",
        &format!(
            "#! /bin/bash -e\nexport LD_PRELOAD='/nowhere/libsqlcipher.so'\n\
             exec -a \"$0\" \"{}\" {} \"$@\"\n",
            root.path().join("electron/bin/electron").display(),
            root.path().join("element/share/element/app.asar").display(),
        ),
    );
    let wrapper = script(
        root.path(),
        "element-with-flags/bin/element-desktop",
        &format!(
            "#! /bin/bash -e\nexec \"{}\" --ozone-platform-hint=auto \"$@\"\n",
            unwrapped.display()
        ),
    );
    let apps = root.path().join("applications");
    write(
        &apps,
        "element-desktop.desktop",
        &entry(&format!("{} %u", wrapper.display())),
    );

    let found = electron_app("element-desktop", &[], root.path(), &[apps], None).unwrap();

    assert_eq!(
        found.resources,
        canonical(root.path().join("element/share/element"))
    );
}

#[test]
fn a_wrapper_naming_the_unpacked_app_itself_leads_to_its_resources() {
    // As nixpkgs wraps Logseq: Electron, given the app's own directory.
    let root = tempfile::tempdir().unwrap();
    write(
        root.path(),
        "logseq/share/logseq/resources/app/package.json",
        "{}",
    );
    script(root.path(), "electron/bin/electron", "\x7fELF");
    let logseq = script(
        root.path(),
        "logseq/bin/logseq",
        &format!(
            "#!/bin/sh\nexec {0}/electron/bin/electron {0}/logseq/share/logseq/resources/app \"$@\"\n",
            root.path().display()
        ),
    );

    let found = electron_app(&logseq.display().to_string(), &[], root.path(), &[], None).unwrap();

    assert_eq!(
        found.resources,
        canonical(root.path().join("logseq/share/logseq/resources"))
    );
}

#[test]
fn a_wrapper_giving_electron_a_script_alone_leads_to_the_script() {
    // As nixpkgs wraps Antares: Electron, given a script no package.json names.
    let root = tempfile::tempdir().unwrap();
    let main = write(root.path(), "antares/lib/antares/main.js", "");
    script(root.path(), "electron/bin/electron", "\x7fELF");
    let antares = script(
        root.path(),
        "antares/bin/antares",
        &format!(
            "#! /bin/bash -e\nexec \"{0}/electron/bin/electron\"  {0}/antares/lib/antares/main.js \"$@\" \n",
            root.path().display()
        ),
    );

    let found = electron_app(&antares.display().to_string(), &[], root.path(), &[], None).unwrap();

    assert_eq!(found.resources, canonical(main));
    assert_eq!(
        journal_name(&antares.display().to_string(), &found.resources),
        "antares"
    );
}

#[test]
fn an_app_that_is_one_script_goes_by_the_program_that_starts_it() {
    // A store path changes with each update, and would leave its logins behind.
    let root = tempfile::tempdir().unwrap();
    write(root.path(), "antares-1.0/lib/antares/main.js", "");
    script(root.path(), "electron/bin/electron", "\x7fELF");
    let bin = root.path().join("antares-1.0/bin");
    let antares = script(
        root.path(),
        "antares-1.0/bin/antares",
        &format!(
            "#! /bin/bash -e\nexec \"{0}/electron/bin/electron\"  {0}/antares-1.0/lib/antares/main.js \"$@\" \n",
            root.path().display()
        ),
    );
    write(
        root.path(),
        "applications/antares-sql.desktop",
        &entry("antares %U"),
    );
    let applications = [root.path().join("applications")];
    let named = |target: &str| {
        let app = electron_app(
            target,
            &[],
            root.path(),
            &applications,
            Some(bin.as_os_str()),
        )
        .unwrap();
        script_app(target, &app)
    };

    assert_eq!(named("antares-sql.desktop"), Some("antares".to_string()));
    assert_eq!(
        named(&antares.display().to_string()),
        Some("antares".to_string())
    );
}

#[test]
fn an_app_with_a_package_is_no_script_app() {
    let root = tempfile::tempdir().unwrap();
    let slack = bundled(root.path()).display().to_string();
    let app = electron_app(&slack, &[], root.path(), &[], None).unwrap();
    assert_eq!(script_app(&slack, &app), None);
}

#[test]
fn an_app_in_a_nix_fhs_sandbox_is_found_under_the_sandboxs_root() {
    let root = tempfile::tempdir().unwrap();
    let slack = bundled(root.path());
    // As nixpkgs' buildFHSEnv makes them, for an app such as Heroic: bwrap
    // starts an init script, which starts the app by the name it has there.
    let rootfs = root.path().join("slack-fhsenv-rootfs");
    fs::create_dir_all(rootfs.join("usr/bin")).unwrap();
    symlink(&slack, rootfs.join("usr/bin/slack")).unwrap();
    let init = script(
        root.path(),
        "slack-init",
        "#!/bin/bash\nsource /etc/profile\nexec slack  \"$@\"\n",
    );
    let program = script(
        root.path(),
        "slack-bwrap",
        &format!(
            "#!/bin/bash\nfor i in {}/*; do :; done\nexec bwrap --symlink {} /init /container-init \"$@\"\n",
            rootfs.display(),
            init.display()
        ),
    );

    let found = electron_app(&program.display().to_string(), &[], root.path(), &[], None).unwrap();

    assert_eq!(
        found.resources,
        canonical(root.path().join("opt/Slack/resources"))
    );
}

#[test]
fn a_symlinked_program_is_followed_to_its_install() {
    let root = tempfile::tempdir().unwrap();
    let slack = bundled(root.path());
    fs::create_dir_all(root.path().join("bin")).unwrap();
    symlink(&slack, root.path().join("bin/slack")).unwrap();

    let found = electron_app("./bin/slack", &[], root.path(), &[], None).unwrap();

    assert_eq!(
        found.resources,
        canonical(root.path().join("opt/Slack/resources"))
    );
    assert_eq!(found.command, None);
}

#[test]
fn an_install_directory_or_its_unpacked_app_is_found() {
    let root = tempfile::tempdir().unwrap();
    write(root.path(), "VSCodium/resources/app/package.json", "{}");

    let found = electron_app("./VSCodium", &[], root.path(), &[], None).unwrap();

    assert_eq!(
        found.resources,
        canonical(root.path().join("VSCodium/resources"))
    );
}

#[test]
fn a_given_command_is_the_apps_own_and_gives_its_arguments() {
    let root = tempfile::tempdir().unwrap();
    let slack = bundled(root.path());
    let apps = root.path().join("applications");
    write(&apps, "slack.desktop", &entry("slack %U"));
    let command = vec![
        slack.display().to_string(),
        "-u".to_string(),
        "slack://open".to_string(),
    ];

    let found = electron_app("slack.desktop", &command, root.path(), &[apps], None).unwrap();

    assert_eq!(
        found.args,
        vec!["-u".to_string(), "slack://open".to_string()]
    );
    assert_eq!(found.command, Some(command));
}

#[test]
fn a_missing_entry_says_so() {
    let root = tempfile::tempdir().unwrap();

    assert_eq!(
        electron_app(
            "slack",
            &[],
            root.path(),
            &[root.path().to_path_buf()],
            None
        ),
        Err(ElectronError::NoEntry {
            id: "slack.desktop".into()
        })
    );
}

#[test]
fn a_program_that_is_no_electron_app_says_so() {
    let root = tempfile::tempdir().unwrap();
    let vim = script(root.path(), "bin/vim", "\x7fELF");
    let apps = root.path().join("applications");
    write(&apps, "vim.desktop", &entry(&vim.display().to_string()));

    assert!(matches!(
        electron_app("vim", &[], root.path(), &[apps], None),
        Err(ElectronError::NotElectron { .. })
    ));
}

#[test]
fn a_script_naming_itself_ends() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("bin/loop");
    script(
        root.path(),
        "bin/loop",
        &format!("#!/bin/sh\nexec {} \"$@\"\n", path.display()),
    );

    assert!(matches!(
        electron_app("./bin/loop", &[], root.path(), &[], None),
        Err(ElectronError::NotElectron { .. })
    ));
}

#[test]
fn the_entry_electron_apps_wrote_gives_the_apps_own_command() {
    let root = tempfile::tempdir().unwrap();
    let slack = bundled(root.path());
    let apps = root.path().join("applications");
    write(
        &apps,
        "slack.desktop",
        &entry(&format!(
            "domicile open --electron slack.desktop -- {} -s %U",
            slack.display()
        )),
    );

    let found = electron_app("slack.desktop", &[], root.path(), &[apps], None).unwrap();

    assert_eq!(
        found.resources,
        canonical(root.path().join("opt/Slack/resources"))
    );
    assert_eq!(
        found.command,
        Some(vec![slack.display().to_string(), "-s".into()])
    );
}

/// A compiled wrapper as nixpkgs' `makeBinaryWrapper` writes it: an ELF
/// program whose strings name what it sets and runs, and that keeps the
/// `makeCWrapper` command that made it.
fn binary_wrapper(root: &Path, path: &str, strings: &[&Path]) -> PathBuf {
    let mut bytes = b"\x7fELF\x02\x01\x01\0\0\0\0\0\0\0\0\0\x03\0\x3e\0".to_vec();
    bytes.extend_from_slice(&[0xe8, 0x1f, 0x00, 0x48, 0x89, 0xc7]);
    let (program, rest) = strings.split_first().expect("a program");
    let mut command = format!("makeCWrapper '{}'", program.display());
    for string in rest {
        command.push_str(&format!(
            " \\\n    --set 'CHATGPT_EXECUTABLE' '{}'",
            string.display()
        ));
    }
    bytes.extend_from_slice(
        format!(
            "\n\n\n# ---\n# The C-code for this binary wrapper has been generated \
             using the following command:\n\n\n{command}\n\n\n# (Use `nix-shell -p \
             makeBinaryWrapper` to get access to makeCWrapper in your shell)\n\0"
        )
        .as_bytes(),
    );
    let at = root.join(path);
    fs::create_dir_all(at.parent().expect("a parent")).unwrap();
    fs::write(&at, bytes).unwrap();
    fs::set_permissions(&at, fs::Permissions::from_mode(0o755)).unwrap();
    at
}

#[test]
fn compiled_wrappers_are_followed_to_the_app_they_run() {
    // As nixpkgs wraps ChatGPT and Claude: wrapGAppsHook3 compiles the
    // wrapper, which sets the app's Electron binary in a variable and runs a
    // launcher script that names no path of its own.
    let root = tempfile::tempdir().unwrap();
    write(
        root.path(),
        "chatgpt/lib/chatgpt/resources/app.asar",
        "asar",
    );
    let electron = script(root.path(), "chatgpt/lib/chatgpt/ChatGPT", "\x7fELF");
    let launcher = script(
        root.path(),
        "chatgpt/bin/.chatgpt-wrapped",
        "#!/bin/sh\nexec \"$CHATGPT_EXECUTABLE\" \"$@\"\n",
    );
    let wrapper = binary_wrapper(root.path(), "chatgpt/bin/chatgpt", &[&launcher, &electron]);

    let found = electron_app(
        wrapper.to_str().unwrap(),
        &[wrapper.display().to_string()],
        root.path(),
        &[],
        None,
    )
    .unwrap();

    assert_eq!(
        found.resources,
        canonical(root.path().join("chatgpt/lib/chatgpt/resources"))
    );
}

/// An `app.asar` holding `files`, laid out as Electron's asar writes it.
fn asar(root: &Path, path: &str, files: &[(&str, &str)]) {
    let mut entries = serde_json::Map::new();
    let mut body = Vec::new();
    for (name, text) in files {
        entries.insert(
            (*name).to_string(),
            serde_json::json!({ "size": text.len(), "offset": body.len().to_string() }),
        );
        body.extend_from_slice(text.as_bytes());
    }
    asar_with(root, path, entries, &body);
}

/// An `app.asar` whose index names `entries`, over `body`.
fn asar_with(
    root: &Path,
    path: &str,
    entries: serde_json::Map<String, serde_json::Value>,
    body: &[u8],
) {
    let json = serde_json::json!({ "files": entries }).to_string();
    // A pickle holding the JSON string, padded to 4 bytes, inside a pickle
    // holding its size.
    let padded = json.len().div_ceil(4) * 4;
    let mut header = Vec::new();
    header.extend_from_slice(&u32::try_from(padded + 4).unwrap().to_le_bytes());
    header.extend_from_slice(&u32::try_from(json.len()).unwrap().to_le_bytes());
    header.extend_from_slice(json.as_bytes());
    header.resize(padded + 8, 0);
    let mut out = Vec::new();
    out.extend_from_slice(&4u32.to_le_bytes());
    out.extend_from_slice(&u32::try_from(header.len()).unwrap().to_le_bytes());
    out.extend_from_slice(&header);
    out.extend_from_slice(body);
    let at = root.join(path);
    fs::create_dir_all(at.parent().unwrap()).unwrap();
    fs::write(at, out).unwrap();
}

#[test]
fn an_apps_name_is_its_product_name_from_its_asar() {
    let root = tempfile::tempdir().unwrap();
    asar(
        root.path(),
        "resources/app.asar",
        &[
            ("main.js", "x"),
            (
                "package.json",
                r#"{"name":"element-desktop","productName":"Element"}"#,
            ),
        ],
    );

    assert_eq!(app_name(&root.path().join("resources")).unwrap(), "Element");
}

/// As electron-builder's `asarUnpack` leaves Beekeeper Studio's.
#[test]
fn an_apps_name_is_read_beside_its_asar_when_its_package_is_kept_there() {
    let root = tempfile::tempdir().unwrap();
    let package = r#"{"name":"beekeeper-studio"}"#;
    let mut entries = serde_json::Map::new();
    entries.insert(
        "package.json".to_string(),
        serde_json::json!({ "size": package.len(), "unpacked": true }),
    );
    asar_with(root.path(), "resources/app.asar", entries, &[]);
    write(
        root.path(),
        "resources/app.asar.unpacked/package.json",
        package,
    );

    assert_eq!(
        app_name(&root.path().join("resources")).unwrap(),
        "beekeeper-studio"
    );
}

#[test]
fn an_unpacked_apps_name_is_its_package_name_without_a_product_name() {
    let root = tempfile::tempdir().unwrap();
    write(
        root.path(),
        "resources/app/package.json",
        r#"{"name":"codium"}"#,
    );

    assert_eq!(app_name(&root.path().join("resources")).unwrap(), "codium");
}

#[test]
fn an_app_whose_package_cannot_be_read_says_why() {
    let root = tempfile::tempdir().unwrap();
    write(root.path(), "resources/app.asar", "asar");

    let why = app_name(&root.path().join("resources")).unwrap_err();

    assert!(why.contains("app.asar"), "{why}");
}

#[test]
fn an_asar_whose_index_points_past_any_file_is_refused() {
    let root = tempfile::tempdir().unwrap();
    let index = format!(
        r#"{{"files":{{"package.json":{{"offset":"{}","size":{}}}}}}}"#,
        usize::MAX,
        u64::MAX
    );
    let words = [4, 8, 4, index.len() as u32].map(u32::to_le_bytes);
    let asar = root.path().join("app.asar");
    fs::write(&asar, [words.as_flattened(), index.as_bytes()].concat()).unwrap();

    let why = app_name(root.path()).unwrap_err();

    assert!(why.contains("ends inside package.json"), "{why}");
}

#[test]
fn an_app_from_an_entry_logs_under_the_entrys_id() {
    let root = tempfile::tempdir().unwrap();

    assert_eq!(
        journal_name("element-desktop.desktop", &root.path().join("resources")),
        "element-desktop"
    );
    assert_eq!(
        journal_name("slack", &root.path().join("resources")),
        "slack"
    );
}

#[test]
fn an_app_from_a_path_logs_under_its_name() {
    let root = tempfile::tempdir().unwrap();
    write(
        root.path(),
        "resources/app/package.json",
        r#"{"name":"codium"}"#,
    );

    assert_eq!(
        journal_name("/opt/codium/codium", &root.path().join("resources")),
        "codium"
    );
}

#[test]
fn an_app_from_a_path_without_a_readable_name_logs_under_its_files_name() {
    let root = tempfile::tempdir().unwrap();

    assert_eq!(
        journal_name("/opt/codium/codium", &root.path().join("resources")),
        "codium"
    );
}

#[test]
fn an_entrys_icon_is_its_icon() {
    let root = tempfile::tempdir().unwrap();
    write(
        root.path(),
        "share/applications/element-desktop.desktop",
        "[Desktop Entry]\nType=Application\nName=Element\nIcon=element\nExec=element-desktop\n",
    );

    assert_eq!(
        app_icon(
            "element-desktop.desktop",
            &root.path().join("lib/resources"),
            &[root.path().join("share/applications")],
        ),
        "element"
    );
}

#[test]
fn an_apps_icon_by_path_is_its_packages_icon_file() {
    let root = tempfile::tempdir().unwrap();
    write(
        root.path(),
        "element/share/applications/element-desktop.desktop",
        "[Desktop Entry]\nType=Application\nName=Element\nIcon=element\nExec=element-desktop\n",
    );
    let icon = write(
        root.path(),
        "element/share/icons/hicolor/128x128/apps/element.png",
        "png",
    );
    write(
        root.path(),
        "element/share/icons/hicolor/16x16/apps/element.png",
        "png",
    );
    let program = script(root.path(), "element/bin/element-desktop", "\x7fELF");

    assert_eq!(
        app_icon(
            program.to_str().unwrap(),
            &root.path().join("unwrapped/lib/resources"),
            &[],
        ),
        icon.to_str().unwrap()
    );
}

#[test]
fn an_apps_icon_by_path_is_found_beside_its_resources_too() {
    let root = tempfile::tempdir().unwrap();
    let program = script(root.path(), "wrapper/bin/slack", "#!/bin/sh\n");
    write(
        root.path(),
        "slack/share/applications/slack.desktop",
        "[Desktop Entry]\nType=Application\nName=Slack\nIcon=slack\nExec=slack\n",
    );

    assert_eq!(
        app_icon(
            program.to_str().unwrap(),
            &root.path().join("slack/lib/slack/resources"),
            &[],
        ),
        "slack"
    );
}

#[test]
fn a_generic_electron_is_followed_to_the_apps_own_directory() {
    // As nixpkgs wraps WebCord and Session: Electron, given the package.
    let root = tempfile::tempdir().unwrap();
    let app = root.path().join("lib/node_modules/webcord");
    write(&app, "app/code/main.js", "");
    write(
        &app,
        "package.json",
        r#"{"name":"webcord","main":"app/code/main.js"}"#,
    );
    // Named first, and no app: it has a package.json with no main.
    let no_app = root.path().join("lib/tools");
    write(&no_app, "package.json", r#"{"name":"tools"}"#);
    let electron = script(root.path(), "electron/bin/electron", "\x7fELF");
    let wrapper = script(
        root.path(),
        "bin/webcord",
        &format!(
            "#! /bin/bash -e\nexport NODE_PATH='{}'\nexec \"{}\" {}/ \"$@\"\n",
            no_app.display(),
            electron.display(),
            app.display(),
        ),
    );

    let found = |target: &Path| {
        electron_app(&target.display().to_string(), &[], root.path(), &[], None)
            .unwrap()
            .resources
    };

    assert_eq!(found(&wrapper), canonical(app.clone()));
    assert_eq!(found(&app), canonical(app.clone()));
    assert_eq!(app_name(&app), Ok("webcord".into()));
    assert!(matches!(
        electron_app(&no_app.display().to_string(), &[], root.path(), &[], None),
        Err(ElectronError::NotElectron { .. })
    ));
}

#[test]
fn a_generic_electron_is_followed_to_the_app_whose_main_it_is_given() {
    // As nixpkgs wraps Threema: Electron, given the package's main.
    let root = tempfile::tempdir().unwrap();
    let app = root.path().join("opt/threema");
    let main = write(&app, "dist/src/main.js", "");
    let other = write(&app, "dist/src/menu.js", "");
    write(&app, "dist/package.json", r#"{"type":"module"}"#);
    write(
        &app,
        "package.json",
        r#"{"name":"threema","main":"dist/src/main.js"}"#,
    );
    let electron = script(root.path(), "electron/bin/electron", "\x7fELF");
    let wrapper = script(
        root.path(),
        "bin/threema",
        &format!(
            "#! /bin/bash -e\nexec \"{}\" {} \"$@\"\n",
            electron.display(),
            main.display(),
        ),
    );

    let found = |target: &Path| {
        electron_app(&target.display().to_string(), &[], root.path(), &[], None)
            .map(|app| app.resources)
    };

    assert_eq!(found(&wrapper), Ok(canonical(app)));
    assert!(matches!(
        found(&other),
        Err(ElectronError::NotElectron { .. })
    ));
}
