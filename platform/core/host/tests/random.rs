//! Whatever programs send the desktop, and whatever its files hold: read or
//! refused, never the end of the desktop.

use std::path::Path;

use domicile_host::dbus_json::{read, written};
use domicile_host::file_filters::{extensions, MimeTypes};
use domicile_host::global_shortcuts::Saved;
use domicile_host::index_file;
use domicile_host::ipc::parse_chrome;
use domicile_host::notifications::{Hints, Image, Notifications, Notify};
use domicile_host::thumbnail::thumbnail;
use domicile_host::tray::{address, item, Pixmap, Properties, Status, TrayIcons};
use domicile_host::uri::{percent_decoded, percent_encoded, strictly_percent_decoded, PATH};
use domicile_host::wallpaper::local_path;
use test_noise::{damaged, each_seed, number, text, Lines, Random};

const GLOBS: &str = "50:image/png:*.png\n50:image/png:*.[pP][nN][gG]:cs\n# a comment\n";

const INDEX: &str = "domicile-file-index 1\nNotes/today.org\nsrc\n";

const SHORTCUTS: &str = r#"{"obs":{"talk":"Super+T","mute":null}}"#;

const URI: &str = "file:///home/u/a%20picture%2Epng";

const BODY: &str = r#"[[["a",1]],{"/o":{"signature":"(id)","value":[-1,0.5]}},7,"a{sv}"]"#;

const BODY_SIGNATURE: &str = "a(si)a{ov}tg";

fn damaged_text(random: &mut Random, whole: &str) -> String {
    String::from_utf8_lossy(&damaged(random, whole.as_bytes())).into_owned()
}

/// A picture of random pixels, as a PNG.
fn picture(random: &mut Random) -> Vec<u8> {
    let (width, height) = (1 + random.below(400), 1 + random.below(20));
    let (color, channels) = random.of(&[
        (png::ColorType::Grayscale, 1),
        (png::ColorType::GrayscaleAlpha, 2),
        (png::ColorType::Rgb, 3),
        (png::ColorType::Rgba, 4),
    ]);
    let samples: Vec<u8> = (0..width * height * channels)
        .map(|_| random.of(&[0, 9, 255]))
        .collect();
    let mut bytes = Vec::new();
    let mut encoder = png::Encoder::new(&mut bytes, width as u32, height as u32);
    encoder.set_color(color);
    let mut writer = encoder.write_header().expect("a header");
    writer.write_image_data(&samples).expect("its samples");
    writer.finish().expect("its end");
    bytes
}

fn side(random: &mut Random) -> i32 {
    random.of(&[0, 1, 3, 16, 200, -1, i32::MAX, i32::MIN])
}

/// The bytes of so many pixels, or some other number.
fn pixels(random: &mut Random, width: i32, height: i32, channels: i32) -> Vec<u8> {
    let whole = [width, height, channels]
        .iter()
        .map(|side| usize::try_from(*side).unwrap_or(0))
        .try_fold(1, usize::checked_mul)
        .filter(|bytes| *bytes < 1 << 20);
    vec![7; whole.unwrap_or(64) + random.of(&[0, 0, 0, 1, 40])]
}

fn image(random: &mut Random) -> Image {
    let (width, height, channels) = (side(random), side(random), random.of(&[3, 4, 4, 0, -1]));
    Image {
        width,
        height,
        rowstride: match random.below(4) {
            0 => side(random),
            _ => width.saturating_mul(channels),
        },
        has_alpha: random.chance(50),
        bits_per_sample: random.of(&[8, 8, 8, 16, -8]),
        channels,
        data: pixels(random, width, height, channels),
    }
}

fn pixmaps(random: &mut Random) -> Vec<Pixmap> {
    (0..random.below(4))
        .map(|_| {
            let (width, height) = (side(random), side(random));
            Pixmap {
                width,
                height,
                argb: pixels(random, width, height, 4),
            }
        })
        .collect()
}

fn files_and_calls(random: &mut Random, lines: &Lines, directory: &Path) {
    let body = damaged_text(random, BODY);
    let signature = match random.below(3) {
        0 => damaged_text(random, BODY_SIGNATURE),
        _ => BODY_SIGNATURE.to_string(),
    };
    if let Ok(values) = read(&signature, &body) {
        assert_eq!(read(&signature, &written(&values)), Ok(values));
    }

    let types = MimeTypes::parse(&damaged_text(random, GLOBS));
    let pattern = random.of(&["*.[pP][nN][gG]", "image/*", "image/png"]);
    let pattern = damaged_text(random, pattern);
    let _ = extensions(&[(random.below(3) as u32, pattern)], &types);

    let uri = damaged_text(random, URI);
    assert_eq!(
        percent_decoded(&percent_encoded(&uri, PATH)),
        uri.as_bytes()
    );
    let _ = (strictly_percent_decoded(&uri), local_path(&uri));
    let _ = address(&uri, ":1.7");

    let file = directory.join("file");
    std::fs::write(&file, damaged(random, INDEX.as_bytes())).expect("an index");
    if let Ok(paths) = index_file::read(&file) {
        assert!(paths.iter().all(|path| !path.starts_with('/')));
    }
    std::fs::write(&file, damaged(random, SHORTCUTS.as_bytes())).expect("the choices");
    let _ = Saved::load(&file);

    let line = lines.value(random, "ChromeMessage").to_string();
    let _ = parse_chrome(&line);
    let _ = parse_chrome(&damaged_text(random, &line));

    let whole = picture(random);
    assert!(thumbnail(&whole).is_some());
    let _ = thumbnail(&damaged(random, &whole));
}

fn tray_and_notifications(
    random: &mut Random,
    words: &[String],
    icons: &mut TrayIcons,
    notifications: &mut Notifications,
) {
    let properties = Properties {
        id: text(random, words),
        title: text(random, words),
        tooltip: text(random, words),
        status: random.of(&[Status::Passive, Status::Active, Status::NeedsAttention]),
        icon_name: text(random, words),
        icon_pixmaps: pixmaps(random),
        attention_icon_name: text(random, words),
        attention_pixmaps: pixmaps(random),
        icon_theme_path: text(random, words),
        menu: text(random, words),
        item_is_menu: random.chance(50),
    };
    let _ = item("item", ":1.7", properties, icons);

    let notified = notifications.notify(
        Notify {
            app_name: text(random, words),
            replaces_id: random.below(9) as u32,
            app_icon: text(random, words),
            summary: text(random, words),
            body: text(random, words),
            actions: (0..random.below(6)).map(|_| text(random, words)).collect(),
            hints: Hints {
                urgency: Some(random.below(5) as u8),
                image_data: random.chance(70).then(|| image(random)),
                image_path: random.chance(50).then(|| text(random, words)),
                ..Hints::default()
            },
            expire_timeout: side(random),
            ..Notify::default()
        }
        .with_files_read(|_| None),
        random.bits(),
    );
    let _ = notifications.invoke(notified.id, &text(random, words));
    let _ = notifications.items();
}

fn a_run(seed: u64, count: usize) {
    let mut random = Random::seeded(seed);
    let lines = Lines::of(
        include_str!("../../protocol/wire/protocol.schema.json"),
        [],
        5,
    );
    let words: Vec<String> = ["sync", "../sync", "data:image/png,", "default", URI]
        .map(str::to_string)
        .into();
    let directory = tempfile::tempdir().expect("a directory");
    let icons = || TrayIcons::new(vec![directory.path().to_path_buf()], None);
    let mut tray = icons();
    let mut notifications = Notifications::new(icons(), 0);
    for _ in 0..count {
        files_and_calls(&mut random, &lines, directory.path());
        tray_and_notifications(&mut random, &words, &mut tray, &mut notifications);
    }
}

#[test]
fn what_programs_send_is_read_or_refused() {
    a_run(number("SEED", 1), 500);
}

/// Hours of it, by hand: `RUNS=1000 cargo test … -- --ignored`.
#[test]
#[ignore = "long; run by hand"]
fn what_programs_send_is_read_or_refused_for_hours() {
    each_seed(|seed| a_run(seed, 5000));
}
