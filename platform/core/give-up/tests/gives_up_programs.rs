//! See `gives_up_the_network_and_programs.rs` on one test a file.

use std::net::TcpListener;
use std::process::Command;

use domicile_give_up::{give_up, Power};

#[test]
fn a_server_keeps_the_network_and_loses_programs() {
    give_up(&[Power::Programs]).expect("the kernel has seccomp");

    assert!(TcpListener::bind("127.0.0.1:0").is_ok());
    assert!(Command::new("true").status().is_err());
}
