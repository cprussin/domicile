//! Runs `domicile-scanner` against SANE's own fake scanner, the `test`
//! driver, which has an option of every kind and a feeder of ten pages.

use std::fs::{File, Permissions};
use std::io::BufReader;
use std::os::unix::fs::PermissionsExt as _;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};

use domicile_control::framed_json::{read_message, write_message};
use serde_json::{json, Value};
use tempfile::TempDir;
use tiff::encoder::colortype::{Gray8, CMYK8};
use tiff::encoder::TiffEncoder;

#[test]
fn it_finds_scanners() {
    let mut app = App::start();
    let reply = app.ask(json!({"type": "devices"}));
    assert_eq!(reply["type"], "devices");
    assert_eq!(
        reply["devices"][0],
        json!({
            "name": "test:0",
            "vendor": "Noname",
            "model": "frontend-tester",
            "kind": "virtual device",
        })
    );
}

#[test]
fn it_describes_every_kind_of_option() {
    let mut app = App::start();
    let options = app.open();

    let resolution = named(&options, "resolution");
    assert_eq!(resolution["title"], "Scan resolution");
    assert_eq!(resolution["group"], "Scan Mode");
    assert_eq!(resolution["kind"], "decimal");
    assert_eq!(resolution["unit"], "dpi");
    assert_eq!(
        resolution["limits"],
        json!({"type": "range", "min": 1.0, "max": 1200.0, "step": 1.0})
    );
    assert_eq!(
        resolution["value"],
        json!({"type": "numbers", "values": [50.0]})
    );

    assert_eq!(
        named(&options, "mode")["limits"],
        json!({"type": "texts", "values": ["Gray", "Color"]})
    );
    assert_eq!(
        named(&options, "mode")["value"],
        json!({"type": "text", "text": "Gray"})
    );
    assert_eq!(
        named(&options, "depth")["limits"],
        json!({"type": "numbers", "values": [1.0, 8.0, 16.0]})
    );
    assert_eq!(
        named(&options, "hand-scanner")["value"],
        json!({"type": "switch", "on": false})
    );
    assert_eq!(named(&options, "br-x")["unit"], "millimeters");
    // Off until `enable-test-options` is on.
    assert_eq!(named(&options, "button")["kind"], "button");
    assert_eq!(named(&options, "button")["active"], false);
    assert_eq!(named(&options, "int-constraint-array")["length"], 6);
    assert_eq!(
        named(&options, "int-constraint-array")["value"],
        Value::Null
    );
}

#[test]
fn setting_an_option_answers_with_all_of_them() {
    let mut app = App::start();
    let options = app.open();
    let options = app.set(&options, "mode", json!({"type": "text", "text": "Color"}));
    assert_eq!(named(&options, "mode")["value"]["text"], "Color");

    // One option can turn others on.
    let options = app.set(
        &options,
        "enable-test-options",
        json!({"type": "switch", "on": true}),
    );
    let table = named(&options, "int-constraint-array");
    assert_eq!(table["active"], true);
    assert_eq!(table["value"]["values"].as_array().map(Vec::len), Some(6));
    let numbers = json!({"type": "numbers", "values": [4.0, 6.0, 8.0, 10.0, 12.0, 14.0]});
    let options = app.set(&options, "int-constraint-array", numbers.clone());
    assert_eq!(named(&options, "int-constraint-array")["value"], numbers);

    let fraction = json!({"type": "numbers", "values": [42.5]});
    let options = app.set(&options, "fixed", fraction.clone());
    assert_eq!(named(&options, "fixed")["value"], fraction);

    let button = named(&options, "button")["option"].clone();
    let pressed = app.ask(json!({"type": "press", "option": button}));
    assert_eq!(pressed["type"], "options");
}

#[test]
fn a_value_that_does_not_fit_is_refused() {
    let mut app = App::start();
    let options = app.open();
    for (name, value) in [
        ("resolution", json!({"type": "text", "text": "high"})),
        (
            "resolution",
            json!({"type": "numbers", "values": [1.0, 2.0]}),
        ),
        ("resolution", json!({"type": "numbers", "values": [1e9]})),
        ("mode", json!({"type": "text", "text": "x".repeat(10_000)})),
    ] {
        let option = named(&options, name)["option"].clone();
        let reply = app.ask(json!({"type": "set", "option": option, "value": value}));
        assert_eq!(reply["type"], "refused", "{name} took {value}");
        assert_eq!(reply["trouble"], "unsupported");
    }
}

#[test]
fn it_scans_a_page_to_a_png() {
    let mut app = App::start();
    let options = app.open();
    let options = app.set(&options, "mode", json!({"type": "text", "text": "Color"}));
    app.set(
        &options,
        "test-picture",
        json!({"type": "text", "text": "Color pattern"}),
    );

    let (reply, progress) = app.scan();
    assert_eq!(reply["type"], "scanned", "{reply}");
    assert_eq!(progress.first(), Some(&json!(0)));
    assert_eq!(progress.last(), Some(&json!(100)));

    let page = png(&reply);
    assert_eq!(page.color_type, png::ColorType::Rgb);
    assert_eq!(reply["page"]["width"], page.width);
    assert_eq!(reply["page"]["height"], page.height);
}

#[test]
fn it_scans_every_depth_and_order_of_colors() {
    let mut app = App::start();
    let mut options = app.open();
    for (mode, depth, three_pass, color, bits) in [
        (
            "Gray",
            1.0,
            false,
            png::ColorType::Grayscale,
            png::BitDepth::One,
        ),
        (
            "Gray",
            16.0,
            false,
            png::ColorType::Grayscale,
            png::BitDepth::Sixteen,
        ),
        (
            "Color",
            1.0,
            false,
            png::ColorType::Rgb,
            png::BitDepth::Eight,
        ),
        (
            "Color",
            16.0,
            false,
            png::ColorType::Rgb,
            png::BitDepth::Sixteen,
        ),
        (
            "Color",
            8.0,
            true,
            png::ColorType::Rgb,
            png::BitDepth::Eight,
        ),
    ] {
        options = app.set(&options, "mode", json!({"type": "text", "text": mode}));
        options = app.set(
            &options,
            "depth",
            json!({"type": "numbers", "values": [depth]}),
        );
        if mode == "Color" {
            options = app.set(
                &options,
                "three-pass",
                json!({"type": "switch", "on": three_pass}),
            );
        }
        let (reply, _) = app.scan();
        assert_eq!(reply["type"], "scanned", "{mode} at {depth} bits: {reply}");
        let page = png(&reply);
        assert_eq!((page.color_type, page.bit_depth), (color, bits));
    }
}

#[test]
fn a_scanner_that_does_not_know_the_length_still_gives_a_page() {
    let mut app = App::start();
    let options = app.open();
    app.set(
        &options,
        "hand-scanner",
        json!({"type": "switch", "on": true}),
    );
    let (reply, progress) = app.scan();
    assert_eq!(reply["type"], "scanned", "{reply}");
    assert_eq!(progress, [Value::Null]);
    assert_eq!(reply["page"]["height"], png(&reply).height);
}

#[test]
fn a_feeder_gives_its_pages_then_is_empty() {
    let mut app = App::start();
    let options = app.open();
    app.set(
        &options,
        "source",
        json!({"type": "text", "text": "Automatic Document Feeder"}),
    );
    for page in 1..=10 {
        let (reply, _) = app.scan();
        assert_eq!(reply["type"], "scanned", "page {page}: {reply}");
    }
    let (reply, _) = app.scan();
    assert_eq!(reply["type"], "feeder_empty");
    assert_eq!(app.pages(), 10);
}

#[test]
fn a_canceled_scan_leaves_no_file_and_the_scanner_ready() {
    let mut app = App::start();
    let options = app.open();
    let options = app.set(
        &options,
        "resolution",
        json!({"type": "numbers", "values": [1200.0]}),
    );
    // The driver waits between reads, so the cancel lands during the scan.
    let options = app.set(
        &options,
        "read-delay",
        json!({"type": "switch", "on": true}),
    );
    app.set(
        &options,
        "read-delay-duration",
        json!({"type": "numbers", "values": [200_000.0]}),
    );
    let scan = app.send(json!({"type": "scan"}));
    assert_eq!(app.next()["type"], "progress");
    let cancel = app.send(json!({"type": "cancel", "scan": scan}));

    let reply = app.reply(scan);
    assert_eq!(reply, json!({"type": "canceled", "id": scan}));
    assert_eq!(app.reply(cancel)["type"], "done");
    assert_eq!(app.pages(), 0);
    assert!(!app.open().is_empty());
}

#[test]
fn what_goes_wrong_has_a_name() {
    let mut app = App::start();
    let options = app.open();
    for (status, trouble) in [
        ("SANE_STATUS_JAMMED", "jammed"),
        ("SANE_STATUS_COVER_OPEN", "cover_open"),
        ("SANE_STATUS_IO_ERROR", "unreachable"),
        ("SANE_STATUS_ACCESS_DENIED", "access_denied"),
        ("SANE_STATUS_DEVICE_BUSY", "busy"),
        ("SANE_STATUS_NO_MEM", "other"),
    ] {
        app.set(
            &options,
            "read-return-value",
            json!({"type": "text", "text": status}),
        );
        let (reply, _) = app.scan();
        assert_eq!(reply["trouble"], trouble, "{status}: {reply}");
        assert_eq!(app.pages(), 0);
    }
}

#[test]
fn a_scanned_page_is_made_to_a_recipe() {
    let mut app = App::start();
    app.open();
    let (scanned, _) = app.scan();
    let from = scanned["page"]["path"].clone();
    let made = app.ask(json!({
        "type": "develop",
        "from": from,
        "recipe": {"turns": "right", "colors": "gray", "deep": true},
        "longest": 100,
    }));
    assert_eq!(made["type"], "developed", "{made}");
    assert_eq!(made["histogram"]["red"].as_array().map(Vec::len), Some(256));
    assert_eq!(app.pages(), 2);

    let (old, new) = (png(&scanned), png(&made));
    assert_eq!(new.width.max(new.height), 100);
    assert_eq!(new.width < new.height, old.height < old.width);
    assert_eq!(new.bit_depth, png::BitDepth::Sixteen);

    // The fake scanner's page is one color, with nothing on it to find.
    let things = app.ask(json!({"type": "find_things", "from": from, "dpi": 50.0}));
    assert_eq!(
        things,
        json!({"type": "things", "areas": [], "id": things["id"]})
    );

    let missing = app.ask(json!({
        "type": "develop",
        "from": "/nowhere.png",
        "recipe": {},
        "longest": null,
    }));
    assert_eq!(missing["type"], "refused");
}

#[test]
fn pages_are_saved_with_their_text() {
    let mut app = App::start();
    app.open();
    let (scanned, _) = app.scan();
    let page = json!({"path": scanned["page"]["path"], "dpi": 50.0, "turns": "none"});
    let bill = app.folder.path().join("bill.pdf");
    let save = json!({
        "type": "save",
        "files": [{"path": bill, "pages": [page, page]}],
        "making": making("eng"),
        "clash": "ask",
    });

    // This computer has no Tesseract, then no French.
    let prepare = |language| json!({"type": "prepare", "page": page, "making": making(language)});
    let unread = app.ask(prepare("eng"));
    assert_eq!(unread["text"], "no_reader", "{unread}");
    app.install_tesseract();
    assert_eq!(app.ask(prepare("fra"))["text"], "no_language");
    let read = app.ask(prepare("eng"));
    assert_eq!(read["text"], "read");
    assert_eq!(read["first_line"], "Gas bill");
    assert!(read["bytes"].as_u64() > Some(0));

    let saved = app.ask(save.clone());
    assert_eq!(saved["type"], "saved", "{saved}");
    let pdf = std::fs::read(&bill).expect("it was saved");
    assert!(pdf.starts_with(b"%PDF-1.7"));
    assert_eq!(saved["files"][0]["bytes"], pdf.len());

    let taken = app.ask(save.clone());
    assert_eq!(taken["type"], "name_taken");
    assert_eq!(taken["paths"], json!([bill]));

    // Only a name: the file is on its way to another app.
    let mut sent = save.clone();
    sent["files"][0]["path"] = json!("bill.pdf");
    let sent = app.ask(sent);
    let path = app.folder.path().join("domicile/scanner/sent/bill.pdf");
    assert_eq!(sent["files"][0]["path"], json!(path));
    assert!(path.exists());

    let mut nowhere = save;
    nowhere["files"][0]["path"] = json!("/nowhere/bill.pdf");
    assert_eq!(app.ask(nowhere)["type"], "refused");
}

#[test]
fn text_alone_is_saved_only_once_it_is_read() {
    let mut app = App::start();
    let blank = app.ask(json!({"type": "blank", "width": 40, "height": 40, "dpi": 50.0}));
    let page = json!({"path": blank["pages"][0]["page"]["path"], "dpi": 50.0, "turns": "none"});
    let bill = app.folder.path().join("bill.txt");
    let save = |language| {
        let mut making = making(language);
        making["format"] = json!("text");
        json!({
            "type": "save",
            "files": [{"path": bill, "pages": [page]}],
            "making": making,
            "clash": "ask",
        })
    };

    let no_reader = app.ask(save("eng"));
    assert_eq!(no_reader["type"], "refused", "{no_reader}");
    app.install_tesseract();
    let no_language = app.ask(save("fra"));
    assert_eq!(no_language["type"], "refused", "{no_language}");
    assert!(!bill.exists());

    assert_eq!(app.ask(save("eng"))["type"], "saved");
    assert_eq!(
        std::fs::read_to_string(&bill).expect("it was saved"),
        "Gas bill\n"
    );
}

#[test]
fn a_reader_that_quits_early_does_not_end_the_service() {
    let mut app = App::start();
    app.install_tesseract();
    app.open();
    // A scan's driver lets a write no one reads end the process.
    app.scan();
    // More than a pipe holds, so writing it to one waits for a reader.
    let blank = app.ask(json!({"type": "blank", "width": 400, "height": 400, "dpi": 50.0}));
    let page = json!({"path": blank["pages"][0]["page"]["path"], "dpi": 50.0, "turns": "none"});

    // The reader ends without reading a page in a language it lacks.
    let unread = app.ask(json!({"type": "prepare", "page": page, "making": making("fra")}));
    assert_eq!(unread["text"], "no_language", "{unread}");
}

#[test]
fn a_page_says_which_way_is_up() {
    let mut app = App::start();
    app.open();
    let (scanned, _) = app.scan();
    let ask = json!({"type": "find_upright", "from": scanned["page"]["path"], "dpi": 50.0});
    let unread = app.ask(ask.clone());
    assert_eq!(
        (&unread["text"], &unread["turns"]),
        (&json!("no_reader"), &json!("none"))
    );
    app.install_tesseract();
    let read = app.ask(ask);
    assert_eq!(
        (&read["text"], &read["turns"]),
        (&json!("read"), &json!("right"))
    );
}

#[test]
fn the_options_are_read_again() {
    let mut app = App::start();
    let opened = app.open();
    assert_eq!(options(app.ask(json!({"type": "refresh"}))), opened);
}

#[test]
fn files_and_blank_paper_are_added_as_pages() {
    let mut app = App::start();
    app.open();
    let (scanned, _) = app.scan();
    let page = json!({"path": scanned["page"]["path"], "dpi": 50.0, "turns": "none"});
    let blank = app.ask(json!({"type": "blank", "width": 60, "height": 40, "dpi": 150.0}));
    assert_eq!(blank["type"], "added", "{blank}");
    let blank = &blank["pages"][0];
    assert_eq!(
        (&blank["page"]["width"], &blank["dpi"]),
        (&json!(60), &json!(150.0))
    );
    let blank = json!({"path": blank["page"]["path"], "dpi": 150.0, "turns": "none"});

    // Two pages saved, one gray and one black and white, come back.
    let file = app.folder.path().join("two.tiff");
    let mut making = making("eng");
    making["format"] = json!("tiff");
    making["language"] = Value::Null;
    let saved = app.ask(json!({
        "type": "save",
        "files": [{"path": file, "pages": [page, blank]}],
        "making": making,
        "clash": "ask",
    }));
    assert_eq!(saved["type"], "saved", "{saved}");
    let added = app.ask(json!({"type": "add", "path": file}));
    assert_eq!(added["pages"].as_array().map(Vec::len), Some(2), "{added}");
    assert_eq!(added["pages"][0]["page"]["width"], scanned["page"]["width"]);
    assert_eq!(added["pages"][1]["page"]["width"], 60);
    assert_eq!(added["pages"][1]["dpi"], 150.0);

    // A file whose second page is cut short adds neither.
    let bytes = std::fs::read(&file).expect("it was saved");
    let cut = app.folder.path().join("cut.tiff");
    std::fs::write(&cut, &bytes[..bytes.len() - 20]).expect("the folder takes a file");
    let kept = app.pages();
    assert_eq!(
        app.ask(json!({"type": "add", "path": cut}))["type"],
        "refused"
    );
    assert_eq!(app.pages(), kept);

    // Nothing here reads PDFs.
    let pdf = app.folder.path().join("a.pdf");
    std::fs::write(&pdf, "%PDF-1.7").expect("the folder takes a file");
    let refused = app.ask(json!({"type": "add", "path": pdf}));
    assert_eq!(refused["why"], "pdftoppm, from Poppler, is not installed");
    assert_eq!(
        app.ask(json!({"type": "add", "path": "/nowhere"}))["type"],
        "refused"
    );
}

#[test]
fn a_file_with_a_page_that_does_not_read_adds_none() {
    let mut app = App::start();
    let path = app.folder.path().join("two.tiff");
    let mut file = File::create(&path).expect("the folder takes a file");
    let mut encoder = TiffEncoder::new(&mut file).expect("a TIFF");
    encoder
        .write_image::<Gray8>(2, 1, &[0, 255])
        .expect("written");
    // CMYK, which is not read.
    encoder
        .write_image::<CMYK8>(1, 1, &[0; 4])
        .expect("written");
    let refused = app.ask(json!({"type": "add", "path": path}));
    assert_eq!(refused["type"], "refused", "{refused}");
    assert_eq!(app.pages(), 0);
}

#[test]
fn a_page_is_kept_until_the_app_removes_it() {
    let mut app = App::start();
    app.open();
    let (reply, _) = app.scan();
    assert_eq!(app.pages(), 1);
    let path = reply["page"]["path"].clone();
    let removed = app.ask(json!({"type": "remove", "pages": [path]}));
    assert_eq!(removed["type"], "done");
    assert_eq!(app.pages(), 0);

    let elsewhere = app.folder.path().join("dll.conf");
    let refused = app.ask(json!({"type": "remove", "pages": [elsewhere]}));
    assert_eq!(refused["type"], "refused");
    assert!(elsewhere.exists());
}

#[test]
fn a_request_it_cannot_carry_out_is_refused_and_the_next_answered() {
    let mut app = App::start();
    assert_eq!(app.ask(json!({"type": "dance"}))["type"], "refused");
    let unopened = app.ask(json!({"type": "scan"}));
    assert_eq!(unopened["why"], "no scanner is open");
    let unknown = app.ask(json!({"type": "open", "device": "test:99"}));
    assert_eq!(unknown["type"], "refused");
    assert!(!app.open().is_empty());
    assert_eq!(app.ask(json!({"type": "close"}))["type"], "done");
}

#[test]
fn it_ends_when_the_app_does() {
    let mut app = App::start();
    app.open();
    app.input = None;
    let status = app.service.wait().expect("the service is this test's");
    assert!(status.success());
}

#[test]
fn a_page_without_a_color_card_makes_no_profile() {
    let mut app = App::start();
    let options = app.open();
    app.set(&options, "mode", json!({"type": "text", "text": "Color"}));
    let (scanned, _) = app.scan();
    let page = &scanned["page"]["path"];
    let files = TempDir::new().expect("a temporary folder");
    let (data, letter) = (files.path().join("card.txt"), files.path().join("a.txt"));
    let grays = (0..24).map(|at| format!("GS{at}"));
    let colors = ('A'..='L').flat_map(|row| (1..=22).map(move |at| format!("{row}{at}")));
    let lines: Vec<String> = colors
        .chain(grays)
        .enumerate()
        .map(|(at, name)| format!("{name} {0} {0} {0}", at % 90))
        .collect();
    let columns = "BEGIN_DATA_FORMAT\nSAMPLE_ID XYZ_X XYZ_Y XYZ_Z\nEND_DATA_FORMAT";
    let list = format!("{columns}\nBEGIN_DATA\n{}\nEND_DATA\n", lines.join("\n"));
    std::fs::write(&data, list).expect("written");
    std::fs::write(&letter, "Dear reader,").expect("written");

    let found = app.ask(json!({"type": "find_card", "from": page, "data": data}));
    assert_eq!(
        found,
        json!({"type": "card", "corners": null, "id": found["id"]})
    );
    let refused = app.ask(json!({"type": "find_card", "from": page, "data": letter}));
    assert_eq!(refused["trouble"], "not_a_card_file");
    let corners = json!([{"x": 0, "y": 0}, {"x": 1, "y": 0}, {"x": 1, "y": 1}, {"x": 0, "y": 1}]);
    let refused = app.ask(
        json!({"type": "make_profile", "from": page, "data": data, "corners": corners, "name": "Mine"}),
    );
    assert_eq!(refused["trouble"], "card_amiss");
    let profiles = app.ask(json!({"type": "profiles"}));
    assert_eq!(profiles["paths"], json!([]));
}

/// The app's end of a running service.
struct App {
    service: Child,
    /// Closed by taking it.
    input: Option<ChildStdin>,
    output: BufReader<ChildStdout>,
    asked: u64,
    /// Holds SANE's configuration and the pages.
    folder: TempDir,
}

impl App {
    fn start() -> Self {
        let folder = tempfile::tempdir().expect("a temporary folder");
        std::fs::write(folder.path().join("dll.conf"), "test\n").expect("the folder takes a file");
        let mut service = Command::new(env!("CARGO_BIN_EXE_domicile-scanner"))
            .env("SANE_CONFIG_DIR", folder.path())
            .env("XDG_STATE_HOME", folder.path())
            // Where nothing is, until a test puts it there.
            .env("PATH", folder.path().join("programs"))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .expect("the service starts");
        Self {
            input: service.stdin.take(),
            output: BufReader::new(service.stdout.take().expect("piped")),
            service,
            asked: 0,
            folder,
        }
    }

    /// Puts a stand-in for Tesseract on the service's path. It knows one
    /// language, and reads the same on every page.
    fn install_tesseract(&self) {
        let programs = self.folder.path().join("programs");
        std::fs::create_dir(&programs).expect("the folder takes another");
        let script = "#!/bin/sh
while read -r _; do :; done
if [ \"$4\" = osd ]; then
  printf 'Rotate: 90\\nOrientation confidence: 15.26\\n'
  exit 0
fi
if [ \"$4\" != eng ]; then
  echo \"Failed loading language '$4'\" >&2
  exit 1
fi
printf 'level\\n4\\t1\\t1\\t1\\t1\\t0\\t5\\t5\\t60\\t10\\t-1\\t\\n'
printf '5\\t1\\t1\\t1\\t1\\t1\\t5\\t5\\t25\\t10\\t96\\tGas\\n'
printf '5\\t1\\t1\\t1\\t1\\t2\\t35\\t5\\t30\\t10\\t95\\tbill\\n'
";
        let program = programs.join("tesseract");
        std::fs::write(&program, script).expect("the folder takes a file");
        std::fs::set_permissions(&program, Permissions::from_mode(0o755))
            .expect("it is this test's");
    }

    /// How many pages are kept.
    fn pages(&self) -> usize {
        std::fs::read_dir(self.folder.path().join("domicile/scanner/pages"))
            .expect("the service made it")
            .count()
    }

    /// Sends `request` and gives its id.
    fn send(&mut self, mut request: Value) -> u64 {
        self.asked += 1;
        request["id"] = self.asked.into();
        write_message(self.input.as_mut().expect("not closed"), &request)
            .expect("the service reads");
        self.asked
    }

    fn next(&mut self) -> Value {
        read_message(&mut self.output)
            .expect("a whole message")
            .expect("the service is running")
    }

    /// The reply to the request `id`, past any events.
    fn reply(&mut self, id: u64) -> Value {
        loop {
            let message = self.next();
            if message["id"] == id {
                return message;
            }
            assert_eq!(message["type"], "progress", "{message}");
        }
    }

    fn ask(&mut self, request: Value) -> Value {
        let id = self.send(request);
        self.reply(id)
    }

    /// Opens the fake scanner at 50 dpi: it starts at 50 65536ths of one.
    fn open(&mut self) -> Vec<Value> {
        let options = options(self.ask(json!({"type": "open", "device": "test:0"})));
        self.set(
            &options,
            "resolution",
            json!({"type": "numbers", "values": [50.0]}),
        )
    }

    fn set(&mut self, options_were: &[Value], name: &str, value: Value) -> Vec<Value> {
        let option = named(options_were, name)["option"].clone();
        options(self.ask(json!({"type": "set", "option": option, "value": value})))
    }

    /// The reply to a scan, and each percent told before it.
    fn scan(&mut self) -> (Value, Vec<Value>) {
        let id = self.send(json!({"type": "scan"}));
        let mut progress = Vec::new();
        loop {
            let message = self.next();
            if message["id"] == id {
                return (message, progress);
            }
            assert_eq!(
                (&message["type"], &message["scan"]),
                (&json!("progress"), &json!(id))
            );
            progress.push(message["percent"].clone());
        }
    }
}

impl Drop for App {
    fn drop(&mut self) {
        // It ends once its input closes; a test that failed may have left it
        // scanning.
        self.input = None;
        let _ = self.service.kill();
        let _ = self.service.wait();
    }
}

/// How to make a PDF, with its text read in `language`.
fn making(language: &str) -> Value {
    json!({
        "format": "pdf",
        "quality": 80,
        "shrink": "balanced",
        "compression": "automatic",
        "language": language,
        "deep": false,
        "color_space": "srgb",
        "embed_profile": false,
        "archive": false,
        "paper": "scan",
        "title": "",
        "author": "",
        "password": "",
    })
}

fn options(reply: Value) -> Vec<Value> {
    assert_eq!(reply["type"], "options", "{reply}");
    reply["options"].as_array().expect("a list").clone()
}

fn named<'a>(options: &'a [Value], name: &str) -> &'a Value {
    options
        .iter()
        .find(|option| option["name"] == name)
        .unwrap_or_else(|| panic!("no option is named {name}"))
}

/// The header of the PNG a scan's `reply` names, once all of it reads.
fn png(reply: &Value) -> png::OutputInfo {
    let path = reply["page"]["path"].as_str().expect("a path");
    let file = BufReader::new(File::open(path).expect("the page is there"));
    let mut reader = png::Decoder::new(file).read_info().expect("a PNG");
    let mut pixels = vec![0; reader.output_buffer_size().expect("a small page")];
    reader.next_frame(&mut pixels).expect("whole")
}
