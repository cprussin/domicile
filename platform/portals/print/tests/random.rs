//! Print servers and applications that say broken things: the printers are
//! offered or not, and nothing ends the portal.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::os::unix::net::{UnixListener, UnixStream};

use domicile_portal_print::cups::{Cups, Endpoint};
use domicile_portal_print::ipp::{self, Attribute, Group, Message, Value};
use domicile_portal_print::print_settings::{page_setup, settings, Preset};
use domicile_portal_print::save_to_pdf;
use domicile_protocol::{PageRange, PrintOptions, Printer};
use test_noise::{damaged, each_seed, number, text, words_in, Random};

/// An answer to any question, about one printer.
fn an_answer() -> Message {
    let keywords = |name: &str, values: &[&str]| {
        Attribute::new(
            name,
            values
                .iter()
                .map(|value| Value::Keyword(value.to_string()))
                .collect(),
        )
    };
    Message {
        code: 0,
        request_id: 1,
        groups: vec![Group {
            tag: ipp::PRINTER,
            attributes: vec![
                Attribute::new("printer-name", vec![Value::Name("office".into())]),
                Attribute::new("printer-info", vec![Value::Text("Office laser".into())]),
                keywords(
                    "media-supported",
                    &[
                        "iso_a4_210x297mm",
                        "na_letter_8.5x11in",
                        "oe_photo-l_3.5x5in",
                    ],
                ),
                keywords("media-default", &["iso_a4_210x297mm"]),
                keywords("sides-supported", &["one-sided", "two-sided-long-edge"]),
                keywords("print-color-mode-supported", &["color", "monochrome"]),
                Attribute::new(
                    "orientation-requested-supported",
                    vec![Value::Enum(3), Value::Enum(4)],
                ),
                Attribute::new("print-quality-supported", vec![Value::Enum(4)]),
                Attribute::new(
                    "copies-supported",
                    vec![Value::Range {
                        lower: 1,
                        upper: 99,
                    }],
                ),
                Attribute::new("page-ranges-supported", vec![Value::Boolean(true)]),
            ],
        }],
    }
}

/// Answers what `stream` asks with a damaged [`an_answer`].
fn answered(random: &mut Random, stream: UnixStream) {
    let mut reader = BufReader::new(stream);
    let mut length = 0;
    let mut line = String::new();
    while line != "\r\n" {
        line.clear();
        reader.read_line(&mut line).expect("a header");
        if let Some(value) = line.strip_prefix("Content-Length: ") {
            length = value.trim().parse().expect("a length");
        }
    }
    let mut request = vec![0; length];
    reader.read_exact(&mut request).expect("a request");
    let mut body = an_answer().encoded(&[]).expect("an answer");
    if random.chance(30) {
        body = damaged(random, &body);
    }
    let mut whole = match random.chance(50) {
        true => format!(
            "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n{:x}\r\n",
            body.len()
        ),
        false => format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n", body.len()),
    }
    .into_bytes();
    whole.extend(body);
    whole.extend(b"\r\n0\r\n\r\n");
    if random.chance(30) {
        whole = damaged(random, &whole);
    }
    reader
        .into_inner()
        .write_all(&whole)
        .expect("an answer sent");
}

/// An application's settings, some as GTK writes them.
fn given(random: &mut Random, words: &[String]) -> HashMap<String, String> {
    [
        "n-copies",
        "print-pages",
        "page-ranges",
        "paper-format",
        "Name",
        "duplex",
        "printer",
    ]
    .into_iter()
    .map(|key| {
        let known = random.of(&["1", "ranges", "0-2,4", "iso_a4", "horizontal", "office"]);
        let value = match random.below(3) {
            0 => text(random, words),
            1 => String::from_utf8_lossy(&damaged(random, b"0-2,4,7-9")).into_owned(),
            _ => known.to_string(),
        };
        (key.to_string(), value)
    })
    .collect()
}

/// What a dialog may answer for `printer`.
fn chosen(
    random: &mut Random,
    words: &[String],
    preset: &Preset,
    printer: &Printer,
) -> PrintOptions {
    let mut options = preset.applied(printer);
    if random.chance(20) {
        options.copies = random.whole() as u32;
        options.media = Some(text(random, words));
        options.pages = vec![PageRange {
            first: random.whole() as u32,
            last: random.whole() as u32,
        }];
    }
    options
}

/// How many printers were offered in `count` dialogs.
fn dialogs(seed: u64, count: usize) -> usize {
    let mut random = Random::seeded(seed);
    let words: Vec<String> = words_in(include_str!("../src/print_settings.rs"))
        .into_iter()
        .collect();
    let directory = tempfile::tempdir().expect("a directory");
    let socket = directory.path().join("cups.sock");
    let listener = UnixListener::bind(&socket).expect("the socket bound");
    let answering = std::thread::spawn(move || {
        let mut random = Random::seeded(seed);
        for stream in listener.incoming() {
            answered(&mut random, stream.expect("a connection"));
        }
    });
    let cups = Cups::new(vec![Endpoint::Socket(socket)], "me".into());
    let mut offered = 0;
    for _ in 0..count {
        let mut printers = cups.printers().map_or(Vec::new(), |found| found.printers);
        offered += printers.len();
        printers.push(save_to_pdf::printer());
        let preset = Preset::read(&given(&mut random, &words), &given(&mut random, &words));
        for printer in printers {
            let options = chosen(&mut random, &words, &preset, &printer);
            settings(&printer.name, &options);
            page_setup(&options);
            let _ = cups.print(&printer.name, &options, &text(&mut random, &words), b"%PDF");
        }
    }
    assert!(
        !answering.is_finished(),
        "seed {seed}: the fake server ended"
    );
    offered
}

#[test]
fn broken_print_servers_and_settings_end_nothing() {
    let offered = dialogs(number("SEED", 1), 300);
    assert!(offered > 50, "only {offered} printers were offered");
}

/// Hours of it, by hand: `RUNS=1000 cargo test … -- --ignored`.
#[test]
#[ignore = "long; run by hand"]
fn broken_print_servers_and_settings_end_nothing_for_hours() {
    each_seed(|seed| {
        dialogs(seed, 5000);
    });
}
