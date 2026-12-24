//! `domicile-files --pdf-words`, as the service runs it.

use std::io::Write as _;
use std::process::{Command, Output, Stdio};

fn words_of(pdf: &[u8]) -> Output {
    let mut child = Command::new(env!("CARGO_BIN_EXE_domicile-files"))
        .arg("--pdf-words")
        .env_clear()
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .expect("it starts");
    let mut stdin = child.stdin.take().expect("a pipe");
    stdin.write_all(pdf).expect("it reads");
    drop(stdin);
    child.wait_with_output().expect("it ends")
}

/// Without a table of where its objects are, as a damaged one.
const PDF: &[u8] = b"%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R
/Resources<</Font<</F 5 0 R>>>>>>endobj
4 0 obj<</Length 41>>stream
BT /F 12 Tf 50 700 Td (Good coffee) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Size 6/Root 1 0 R>>";

#[test]
fn prints_the_words() {
    let read = words_of(PDF);
    assert!(read.status.success());
    assert_eq!(String::from_utf8_lossy(&read.stdout), "Good coffee\n");
}

#[test]
fn fails_on_what_is_no_pdf() {
    let read = words_of(b"no PDF");
    assert!(!read.status.success());
    assert!(read.stdout.is_empty());
}
