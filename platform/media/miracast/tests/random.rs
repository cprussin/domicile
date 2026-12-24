//! TVs that send broken messages: the cast is agreed on or refused, and
//! never ends the service.

use std::io::{BufReader, Write};
use std::os::unix::net::UnixStream;
use std::sync::atomic::AtomicBool;

use domicile_miracast::rtsp::{self, Message, Request, Response};
use domicile_miracast::{session, wfd};
use test_noise::{damaged, each_seed, number, Random};

/// What a TV answers `method` with.
fn answer(random: &mut Random, request: &Request) -> Response {
    let mut answer = request.ok();
    if request.method == "GET_PARAMETER" && !request.body.is_empty() {
        answer = answer.with_header("Content-Type", "text/parameters");
        answer.body = random
            .of(&[
                "wfd_video_formats: 40 00 01 10 0001ffff 1fffffff 00000fff 00 0000 0000 11 none none, 02 08 0001ffff 1fffffff 00000fff 00 0000 0000 11 none none\r\n\
                 wfd_audio_codecs: LPCM 00000003 00, AAC 00000001 00\r\n\
                 wfd_client_rtp_ports: RTP/AVP/UDP;unicast 1028 0 mode=play\r\n",
                "wfd_client_rtp_ports: RTP/AVP/UDP;unicast 65535 0 mode=play\r\n",
                "wfd_video_formats: none\r\n",
            ])
            .to_string();
    }
    answer
}

/// Answers a source as a TV would, damaging some of it, then hangs up.
fn a_tv(mut stream: UnixStream, seed: u64, damage: usize) {
    let mut random = Random::seeded(seed);
    let mut heard = BufReader::new(stream.try_clone().expect("a second end"));
    while let Ok(message) = rtsp::read(&mut heard) {
        let Message::Request(request) = message else {
            continue;
        };
        let mut said = vec![Message::Response(answer(&mut random, &request))];
        if request.body.contains("SETUP") {
            for (cseq, method) in [(1, "SETUP"), (2, "PLAY"), (3, "TEARDOWN")] {
                said.push(Message::Request(Request::new(method, "rtsp://tv", cseq)));
            }
        }
        for message in said {
            let whole = message.to_string().into_bytes();
            let sent = match random.chance(damage) {
                true => damaged(&mut random, &whole),
                false => whole.clone(),
            };
            // One cut short leaves the source waiting for the rest.
            let ends = sent != whole;
            if stream.write_all(&sent).is_err() || ends {
                return;
            }
        }
    }
}

/// Whether the TV and the source got as far as playing.
fn a_cast(seed: u64, damage: usize) -> bool {
    let (tv, source) = UnixStream::pair().expect("a pair");
    let tv = std::thread::spawn(move || a_tv(tv, seed, damage));
    let played = session::start(source, "192.0.2.1")
        .map(|playing| playing.serve(&AtomicBool::new(false)))
        .is_ok();
    tv.join().expect("the TV's own end");
    played
}

fn messages(seed: u64, count: usize) {
    let mut random = Random::seeded(seed);
    let request = Request::new("GET_PARAMETER", "rtsp://localhost/wfd1.0", 0);
    for _ in 0..count {
        let whole = Message::Response(answer(&mut random, &request.clone().with_parameters("?")));
        let bytes = damaged(&mut random, whole.to_string().as_bytes());
        if let Ok(Message::Response(answer)) = rtsp::read(&mut bytes.as_slice()) {
            if let Ok(sink) = wfd::capabilities(&rtsp::parameters(&answer.body)) {
                wfd::chosen(&wfd::negotiate(&sink), "192.0.2.1");
            }
        }
        wfd::is_sink(&damaged(&mut random, &wfd::source_ies()));
    }
}

#[test]
fn broken_messages_are_read_or_refused() {
    messages(number("SEED", 1), 5000);
}

#[test]
fn a_tv_that_breaks_off_ends_only_its_cast() {
    let first = number("SEED", 1);
    let played = (first..first + 200)
        .filter(|seed| a_cast(*seed, 10))
        .count();
    assert!((20..180).contains(&played), "{played} of 200 casts played");
}

/// Hours of it, by hand: `RUNS=1000 cargo test … -- --ignored`.
#[test]
#[ignore = "long; run by hand"]
fn broken_messages_are_read_or_refused_for_hours() {
    each_seed(|seed| {
        messages(seed, 200_000);
        a_cast(seed, 10);
    });
}
