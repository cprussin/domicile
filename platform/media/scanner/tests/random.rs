//! Broken pictures and color profiles, and apps that ask for odd things of
//! them: each is answered, and none ends the service.

use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::mpsc::channel;

use domicile_scanner::folder::Folder;
use domicile_scanner::service::{serve, Asked, Said};
use domicile_scanner::wire::ScannerReply;
use moxcms::ColorProfile;
use serde_json::{json, Value};
use test_noise::{damaged, each_seed, number, Lines, Random};

const SCHEMA: &str = include_str!("../wire/scanner.schema.json");

/// What needs no scanner. Those that do would reach the computer's own.
const ASKED: [&str; 13] = [
    "remove",
    "develop",
    "find_things",
    "find_upright",
    "find_card",
    "measure_card",
    "make_profile",
    "profiles",
    "add",
    "blank",
    "prepare",
    "tidy",
    "save",
];

/// A small picture, in each kind of file a user can add.
fn pictures(random: &mut Random) -> Vec<Vec<u8>> {
    let (width, height) = (1 + random.below(40), 1 + random.below(40));
    let samples: Vec<u8> = (0..width * height * 3)
        .map(|_| random.of(&[0, 9, 200, 255]))
        .collect();
    let (wide, high) = (width as u32, height as u32);

    let mut png = Vec::new();
    let mut encoder = png::Encoder::new(&mut png, wide, high);
    encoder.set_color(png::ColorType::Rgb);
    encoder.set_pixel_dims(Some(png::PixelDimensions {
        xppu: 11811,
        yppu: 11811,
        unit: png::Unit::Meter,
    }));
    let mut writer = encoder.write_header().expect("a PNG");
    writer.write_image_data(&samples).expect("its samples");
    writer.finish().expect("its end");

    let mut jpeg = Vec::new();
    jpeg_encoder::Encoder::new(&mut jpeg, 90)
        .encode(
            &samples,
            width as u16,
            height as u16,
            jpeg_encoder::ColorType::Rgb,
        )
        .expect("a JPEG");

    let mut webp = Vec::new();
    image_webp::WebPEncoder::new(&mut webp)
        .encode(&samples, wide, high, image_webp::ColorType::Rgb8)
        .expect("a WebP");

    let mut tiff = Cursor::new(Vec::new());
    let mut encoder = tiff::encoder::TiffEncoder::new(&mut tiff).expect("a TIFF");
    for _ in 0..2 {
        let mut page = encoder
            .new_image::<tiff::encoder::colortype::RGB8>(wide, high)
            .expect("a page");
        page.resolution(
            tiff::tags::ResolutionUnit::Inch,
            tiff::encoder::Rational { n: 300, d: 1 },
        );
        page.write_data(&samples).expect("its samples");
    }
    vec![png, jpeg, webp, tiff.into_inner()]
}

/// A scan of an IT8 color card that fills the page, and its maker's file.
fn card(random: &mut Random) -> (Vec<u8>, Vec<u8>) {
    const WIDE: usize = 480;
    const TALL: usize = 320;
    let mut samples = vec![90; WIDE * TALL * 3];
    let mut file =
        "BEGIN_DATA_FORMAT\nSAMPLE_ID XYZ_X XYZ_Y XYZ_Z\nEND_DATA_FORMAT\nBEGIN_DATA\n".to_owned();
    let colors = (0..12_u8).flat_map(|row| {
        (0..22).map(move |column| {
            (
                format!("{}{}", char::from(b'A' + row), column + 1),
                row,
                column,
            )
        })
    });
    for (name, row, column) in colors {
        let color = [0; 3].map(|_: u8| 20 + random.below(210) as u8);
        file += &line(&name, color);
        filled(
            &mut samples,
            WIDE,
            (21 + column * 20, 21 + usize::from(row) * 20),
            (20, 20),
            color,
        );
    }
    for gray in 0..24 {
        let color = [240 - 9 * gray as u8; 3];
        file += &line(&format!("GS{gray}"), color);
        filled(&mut samples, WIDE, (gray * 20, 280), (20, 40), color);
    }
    file += "END_DATA\n";
    let mut picture = Vec::new();
    let mut encoder = png::Encoder::new(&mut picture, WIDE as u32, TALL as u32);
    encoder.set_color(png::ColorType::Rgb);
    let mut writer = encoder.write_header().expect("a PNG");
    writer.write_image_data(&samples).expect("its samples");
    writer.finish().expect("its end");
    (picture, file.into_bytes())
}

/// What a maker's file says of a color: its light, about as sRGB has it.
fn line(name: &str, color: [u8; 3]) -> String {
    let [red, green, blue] = color.map(|sample| (f64::from(sample) / 255.0).powf(2.2) * 100.0);
    format!(
        "{name} {:.2} {:.2} {:.2}\n",
        0.436 * red + 0.385 * green + 0.143 * blue,
        0.222 * red + 0.717 * green + 0.061 * blue,
        0.014 * red + 0.097 * green + 0.714 * blue,
    )
}

fn filled(
    samples: &mut [u8],
    wide: usize,
    (left, top): (usize, usize),
    (width, height): (usize, usize),
    color: [u8; 3],
) {
    for y in top..top + height {
        for x in left..left + width {
            samples[(y * wide + x) * 3..][..3].copy_from_slice(&color);
        }
    }
}

/// A request of `lines` that reads and writes only below `directory`, where
/// `pages` are.
fn asked(random: &mut Random, lines: &Lines, directory: &Path, pages: &[PathBuf]) -> Value {
    let shapes = lines.choices("ScannerRequest");
    let shape = loop {
        let shape = &shapes[random.below(shapes.len())];
        let kind = shape["properties"]["type"]["const"]
            .as_str()
            .expect("a kind");
        if ASKED.contains(&kind) {
            break shape;
        }
    };
    let mut request = lines.value_of(random, shape);
    let page = |random: &mut Random| json!(pages[random.below(pages.len())]);
    let kind = shape["properties"]["type"]["const"].clone();
    if let Some(fields) = request.as_object_mut() {
        fields.insert("type".into(), kind);
        for name in ["from", "path"] {
            if fields.contains_key(name) {
                fields.insert(name.into(), page(random));
            }
        }
        if fields.contains_key("data") {
            let data = random.of(&["card", "broken-card"]);
            fields.insert("data".into(), json!(directory.join(data)));
            if random.chance(70) {
                fields.insert("from".into(), json!(directory.join("card.png")));
            }
        }
        if fields.contains_key("corners") && random.chance(70) {
            let corners = [(0, 0), (1, 0), (1, 1), (0, 1)].map(|(x, y)| json!({ "x": x, "y": y }));
            fields.insert("corners".into(), json!(corners));
        }
        if fields.contains_key("width") {
            for name in ["width", "height"] {
                let side = random.of(&[0, 1, 30, 300, u32::MAX]);
                fields.insert(name.into(), json!(side));
            }
        }
        for name in ["pages", "keep"] {
            if fields.contains_key(name) {
                fields.insert(name.into(), json!([page(random)]));
            }
        }
        if let Some(recipe) = fields.get_mut("recipe").and_then(Value::as_object_mut) {
            let profile = random.chance(50).then(|| directory.join("profile"));
            recipe.insert("profile".into(), json!(profile));
        }
        if let Some(to_save) = fields.get_mut("page").and_then(Value::as_object_mut) {
            to_save.insert("path".into(), page(random));
        }
        for file in fields
            .get_mut("files")
            .and_then(Value::as_array_mut)
            .into_iter()
            .flatten()
        {
            if let Some(file) = file.as_object_mut() {
                file.insert(
                    "path".into(),
                    json!(directory.join(format!("saved-{}", random.below(9)))),
                );
                for each in file
                    .get_mut("pages")
                    .and_then(Value::as_array_mut)
                    .into_iter()
                    .flatten()
                {
                    if let Some(each) = each.as_object_mut() {
                        each.insert("path".into(), page(random));
                    }
                }
            }
        }
        // Read by Tesseract, where it is installed.
        if let Some(making) = fields.get_mut("making").and_then(Value::as_object_mut) {
            making.insert("language".into(), Value::Null);
        }
    }
    request
}

/// Asks `count` things of a service. How many it did.
fn a_service(seed: u64, count: usize) -> usize {
    let mut random = Random::seeded(seed);
    let lines = Lines::of(SCHEMA, [], 5);
    let directory = tempfile::tempdir().expect("a directory");
    let whole = directory.path().join("whole.png");
    std::fs::write(&whole, &pictures(&mut random)[0]).expect("a picture");
    let broken = directory.path().join("broken");
    let profiles = [
        ColorProfile::new_srgb(),
        ColorProfile::new_gray_with_gamma(2.2),
        ColorProfile::new_adobe_rgb(),
    ]
    .map(|profile| profile.encode().expect("a profile"));
    let (scan, card) = card(&mut random);
    std::fs::write(directory.path().join("card.png"), scan).expect("a card");
    std::fs::write(directory.path().join("card"), &card).expect("a card's colors");
    let (asks, asking) = channel();
    let folder = Folder::new(&directory.path().join("scanner")).expect("a folder");
    let mut pages = vec![whole.clone(), whole, broken.clone()];
    let mut done = 0;
    let mut left = count;
    let mut ask = |pages: &mut Vec<PathBuf>, random: &mut Random| {
        if left > 0 {
            left -= 1;
            let pictures = pictures(random);
            let picture = &pictures[random.below(pictures.len())];
            let picture = damaged(random, picture);
            std::fs::write(&broken, picture).expect("a broken picture");
            let profile = &profiles[random.below(profiles.len())];
            let profile = damaged(random, profile);
            std::fs::write(directory.path().join("profile"), profile).expect("a broken profile");
            std::fs::write(directory.path().join("broken-card"), damaged(random, &card))
                .expect("a broken card");
            let request = asked(random, &lines, directory.path(), pages);
            if std::env::var_os("SAY").is_some() {
                println!("{left} {request}");
            }
            asks.send(Asked {
                id: left as u64,
                request: serde_json::from_value(request).map_err(|why| why.to_string()),
            })
            .expect("a service that answers");
            true
        } else {
            false
        }
    };
    ask(&mut pages, &mut random);
    let ended = serve(asking, folder, &mut |said| {
        if let Said::Reply { reply, .. } = said {
            match reply {
                ScannerReply::Refused { .. } => {}
                ScannerReply::Added { pages: added } => {
                    done += 1;
                    pages.extend(added.into_iter().map(|added| added.page.path));
                    pages.truncate(20);
                }
                _ => done += 1,
            }
            if !ask(&mut pages, &mut random) {
                return Err(std::io::Error::other("enough"));
            }
        }
        Ok(())
    });
    assert_eq!(ended.expect_err("the end asked for").to_string(), "enough");
    done
}

#[test]
fn a_service_asked_odd_things_of_broken_pictures_answers() {
    let done = a_service(number("SEED", 1), 100);
    assert!(done > 30, "only {done} of 100 were done");
}

/// Hours of it, by hand: `RUNS=1000 cargo test … -- --ignored`.
#[test]
#[ignore = "long; run by hand"]
fn a_service_asked_odd_things_of_broken_pictures_answers_for_hours() {
    each_seed(|seed| {
        a_service(seed, 3000);
    });
}
