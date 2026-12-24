//! Broken desktop entries, icon themes, MIME databases and `mimeapps.list`
//! files, as any package or program can install: each is read or passed over.

use std::fs;
use std::path::{Path, PathBuf};

use domicile_xdg::opening::{file_handler, openers, Places};
use domicile_xdg::{app_names, autostart, desk_terminal, icon_theme, mime_apps, user_dirs};
use test_noise::{damaged, each_seed, number, text, words_in, Random};

const ENTRY: &str = "[Desktop Entry]\nType=Application\nName=Text Editor\nName[de]=Texteditor\n\
    GenericName=Editor\nKeywords=text;write;\nComment=Edits\\ntext\nExec=\"editor\" --new %U --name \"a \\\\$b\" %c %%\n\
    Icon=editor\nStartupWMClass=org.example.Editor\nMimeType=text/plain;text/markdown;\nTerminal=false\n\
    [Desktop Action new]\nName=New\nExec=editor\n";

const THEME: &str = "[Icon Theme]\nName=Papirus\nInherits=breeze,hicolor\nDirectories=16x16/apps,scalable/apps\n\
    [16x16/apps]\nSize=16\nScale=2\nContext=Applications\nType=Fixed\n\
    [scalable/apps]\nSize=48\nMinSize=8\nMaxSize=512\nThreshold=2\nContext=Applications\nType=Threshold\n";

const GLOBS: &str =
    "# globs\n80:text/markdown:*.md\n50:text/plain:*.txt\n50:text/x-readme:readme*:cs\n\
    50:text/plain:__NOGLOBS__\n10:application/x-{a,b}:*.[a-z]{1,2}\n";

const SUBCLASSES: &str =
    "text/markdown text/plain\ntext/x-readme text/plain\ntext/plain application/octet-stream\n";

const LIST: &str = "[Default Applications]\ntext/plain=editor.desktop;other.desktop\ntext/markdown=vim.desktop\n\
    [Added Associations]\ntext/plain=vim.desktop;\n[Removed Associations]\ntext/markdown=editor.desktop\n";

const USER_DIRS: &str = "XDG_DOWNLOAD_DIR=\"$HOME/Downloads\"\nXDG_DESKTOP_DIR=\"/desk\"\n";

/// Writes `whole` at `path`, sometimes damaged.
fn installed(random: &mut Random, path: PathBuf, whole: &str) {
    fs::create_dir_all(path.parent().expect("a parent")).expect("its directory");
    let bytes = match random.chance(70) {
        true => damaged(random, whole.as_bytes()),
        false => whole.as_bytes().to_vec(),
    };
    fs::write(path, bytes).expect("written");
}

fn install(random: &mut Random, data: &Path) {
    for name in ["editor.desktop", "vim.desktop", "kde/other.desktop"] {
        installed(random, data.join("applications").join(name), ENTRY);
    }
    for theme in ["Papirus", "breeze", "hicolor"] {
        installed(
            random,
            data.join("icons").join(theme).join("index.theme"),
            THEME,
        );
        fs::create_dir_all(data.join("icons").join(theme).join("16x16/apps")).expect("icons");
    }
    installed(random, data.join("mime/globs2"), GLOBS);
    installed(random, data.join("mime/subclasses"), SUBCLASSES);
    installed(
        random,
        data.join("mime/aliases"),
        "text/x-markdown text/markdown\n",
    );
    installed(random, data.join("mimeapps.list"), LIST);
}

/// Reads all of what is installed `count` times over. How many files an
/// application was found for.
fn read(seed: u64, count: usize) -> usize {
    let mut random = Random::seeded(seed);
    let words: Vec<String> = words_in(include_str!("../src/desktop_entry.rs"))
        .into_iter()
        .collect();
    let directory = tempfile::tempdir().expect("a directory");
    let data = directory.path();
    let file = data.join("notes.md");
    fs::write(&file, "# Notes").expect("a file");
    let mut opened = 0;
    for _ in 0..count {
        install(&mut random, data);
        let terminal = random.chance(50).then(|| vec!["foot".to_string()]);
        let places = Places {
            data_dirs: vec![data.to_path_buf()],
            lists: vec![data.join("mimeapps.list")],
            terminal: terminal.clone(),
        };
        opened += usize::from(
            file_handler(&file, &places).is_ok_and(|by| by.file_command("a").is_some()),
        );
        // A MIME database that isn't UTF-8 is an error, which is an answer.
        let _ = openers(&file, &places);
        let applications = places.application_dirs();
        let id = text(&mut random, &words);
        app_names::apps(
            &[id.clone(), "editor".into(), "org.example.Editor".into()],
            &applications,
        );
        mime_apps::launch_command(&id, &applications, terminal.as_deref());
        let icons = [data.join("icons")];
        icon_theme::installed(&icons);
        let size = (random.whole().clamp(1, 4096), random.whole().clamp(1, 16));
        icon_theme::directories(&icons, Some("Papirus"), &["apps"], size);
        let _ = autostart::set(
            &data.join("config"),
            &id,
            true,
            std::slice::from_ref(&id),
            false,
        );
        let dirs = damaged(&mut random, USER_DIRS.as_bytes());
        user_dirs::user_dir(
            Some(&String::from_utf8_lossy(&dirs)),
            "XDG_DOWNLOAD_DIR",
            data,
            "Downloads",
        );
        desk_terminal::from_variable(Some(&String::from_utf8_lossy(&damaged(
            &mut random,
            b"[\"foot\"]",
        ))));
    }
    opened
}

#[test]
fn broken_files_are_read_or_passed_over() {
    let opened = read(number("SEED", 1), 300);
    assert!(opened > 30, "only {opened} of 300 files had an application");
}

/// Hours of it, by hand: `RUNS=1000 cargo test … -- --ignored`.
#[test]
#[ignore = "long; run by hand"]
fn broken_files_are_read_or_passed_over_for_hours() {
    each_seed(|seed| {
        read(seed, 5000);
    });
}
