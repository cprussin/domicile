//! What `domicile` reads that it did not write: sites' manifests, Electron
//! apps, logs and requests. Each is read or refused.

use domicile_launch::arguments::arguments;
use domicile_launch::build_progress::{bar, heard, Heard};
use domicile_launch::command::reply;
use domicile_launch::component_log;
use domicile_launch::desktop_entry::{desktop_entry, file_stem, installed_from};
use domicile_launch::electron_app::app_name;
use domicile_launch::electron_schemes::{schemes_switch, with_known};
use domicile_launch::email::link_for;
use domicile_launch::engine_log::EngineLog;
use domicile_launch::paint::Paint;
use domicile_launch::recent_log::{compositor_line, from_journal};
use domicile_launch::redact::redacted;
use domicile_launch::shell_manifest::origins_in;
use domicile_launch::web_app::{manifest_link, web_app};
use std::path::Path;
use test_noise::{damaged, each_seed, number, Random};

const PAGE: &str = r#"<!doctype html><head><link rel="icon" href="/favicon.png">
<LINK REL='Preload Manifest' HREF=manifest.json><link rel=manifest href></head>"#;

const PAGE_URL: &str = "https://music.example/app/";

const MANIFEST: &str = r##"{"name":"Music","start_url":"../?from=app#top","icons":[
{"src":"//cdn.example/icon.svg","type":"image/svg+xml","sizes":"any"},
{"src":"icon.png","sizes":"48x48 512x512","purpose":"maskable any"}]}"##;

const LOG: &str = "[1234:5678:1224/101112.123456:ERROR:chrome/browser/a.cc:42] It broke
[1234:5678:1224/101112.123456:INFO:CONSOLE:7] \"[notifications] one
two\", source: domicile://shell/shell.js (7)
  a line that goes on
2026-12-24T05:47:56.800608Z DEBUG domicile_compositor::tray: read https://u:p@site.example/a?b=\"c\"";

const JOURNAL: &str = r#"{"MESSAGE":[72,105,255],"PRIORITY":"4","__REALTIME_TIMESTAMP":"1798091422336620","SYSLOG_IDENTIFIER":"domicile"}"#;

const BUILD: &str =
    r#"{"step":"built","root":"/shell","module":"dist/shell.js","origins":["https://a.example"]}"#;

const SCHEMES: &str = r#"{"Slack":[{"scheme":"slack-app","privileges":{"standard":true}}]}"#;

const PACKAGE: &str =
    r#"{"name":"shell","domicile":{"shell":"dist/shell.js","origins":["https://a.example"]}}"#;

/// The packed files of an Electron app: a header's sizes, its index, and one
/// file.
fn asar() -> Vec<u8> {
    let package = br#"{"name":"music","productName":"Music"}"#;
    let index = format!(
        r#"{{"files":{{"package.json":{{"offset":"0","size":{}}}}}}}"#,
        package.len()
    );
    let json = index.len() as u32;
    [4, json + 8, json + 4, json]
        .iter()
        .flat_map(|word| word.to_le_bytes())
        .chain(index.bytes())
        .chain(package.iter().copied())
        .collect()
}

fn damaged_text(random: &mut Random, whole: &str) -> String {
    String::from_utf8_lossy(&damaged(random, whole.as_bytes())).into_owned()
}

fn a_run(seed: u64, count: usize) {
    let mut random = Random::seeded(seed);
    let random = &mut random;
    let directory = tempfile::tempdir().expect("a directory");
    let packed = directory.path().join("app.asar");
    std::fs::write(&packed, asar()).expect("an app");
    assert_eq!(app_name(directory.path()), Ok("Music".to_string()));

    let mut engine = EngineLog::new();
    for _ in 0..count {
        let page_url = damaged_text(random, PAGE_URL);
        let _ = manifest_link(&damaged_text(random, PAGE), &page_url);
        if let Ok(app) = web_app(&damaged_text(random, MANIFEST), PAGE_URL, PAGE_URL) {
            let entry = desktop_entry(&app.name, &app.start_url, None, &page_url);
            assert_eq!(installed_from(&entry), Some(page_url));
            assert!(!file_stem(&app.start_url).contains('/'));
        }

        std::fs::write(&packed, damaged(random, &asar())).expect("a broken app");
        let _ = app_name(directory.path());

        let log = damaged_text(random, LOG);
        for line in log.lines() {
            let _ = engine.heard(line);
            let _ = (component_log::compositor(line), compositor_line(line, 0));
        }
        let hidden = redacted(&log, &["It broke".to_string()]);
        assert!(!hidden.contains("It broke"));
        let _ = from_journal(&damaged_text(random, JOURNAL));

        if let Heard::Step(step) = heard(&damaged_text(random, BUILD)) {
            let _ = bar(Paint::PLAIN, &step);
        }
        let _ = reply(&damaged_text(random, BUILD));
        let schemes = damaged_text(random, SCHEMES);
        let _ = (schemes_switch(&schemes), with_known(&schemes));
        let package = damaged_text(random, PACKAGE);
        let _ = origins_in(Path::new("/shell"), &|_| Some(package.clone()));

        let words: Vec<String> = damaged_text(random, "--subject Hi --cc a@b.example mailto:c?d=e")
            .split(' ')
            .map(str::to_string)
            .collect();
        let _ = link_for(&words);
        let _ = arguments(words.into_iter().map(Into::into));
    }
}

#[test]
fn what_others_wrote_is_read_or_refused() {
    a_run(number("SEED", 1), 1000);
}

/// Hours of it, by hand: `RUNS=1000 cargo test … -- --ignored`.
#[test]
#[ignore = "long; run by hand"]
fn what_others_wrote_is_read_or_refused_for_hours() {
    each_seed(|seed| a_run(seed, 20_000));
}
