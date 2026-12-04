import { describe, expect, it } from "bun:test";

import { rustUses } from "./uses-rust";

/** What `text` uses, each as `key entry`, in order. */
const read = (text: string) =>
  rustUses("a.rs", text)
    .sort((a, b) => a.at - b.at)
    .map((use) => ("entry" in use ? `${use.key} ${use.entry}` : use.key));

describe(rustUses, () => {
  it("names each variable read and program started, through aliases and constants", () => {
    expect(
      read(`use std::process::Command as Run;
use std::{env, process};
const GIT: &str = "git";
fn f() {
    let _ = env::var("HOME");
    let _ = std::env::var_os(GIT);
    Run::new(GIT).arg("log");
    process::Command::new(
        "curl",
    );
    tokio::process::Command::new(&GIT);
}`),
    ).toEqual([
      "env HOME",
      "env git",
      "programs git",
      "programs curl",
      "programs git",
    ]);
  });

  it("reads {} for a name built at run time, or the reader handed on", () => {
    expect(
      read(`use std::env::*;
fn f(name: &str, program: String) {
    let _ = std::env::var(name);
    let read = |n: &str| std::env::var(n).ok();
    let _ = std::env::vars();
    let _ = var(name);
    let _ = std::process::Command::new(&program);
    let _ = [1].map(std::env::var);
    unsafe { libc::fork() };
}`),
    ).toEqual([
      "env {}",
      "env {}",
      "env {}",
      "env {}",
      "programs {}",
      "env {}",
      "programs {}",
    ]);
  });

  it("reads a constant bound more than once as unpinned", () => {
    expect(
      read(`const TOOL: &str = "ls";
fn f() { let TOOL = "rm"; std::process::Command::new(TOOL); }`),
    ).toEqual(["programs {}"]);
  });

  it("reads inside macros, and by line patterns where they aren't code", () => {
    expect(
      read(`fn f() {
    println!("{}", std::env::var("TERM").unwrap());
    let v = vec![std::process::Command::new("ls"); 1];
    my_macro!(=> std::env::var("ODD") <=);
}`),
    ).toEqual(["env TERM", "programs ls", "env ODD"]);
  });

  it("reads the network where it is imported or named", () => {
    expect(
      read(`use std::net::TcpListener;
use tokio::net::UdpSocket as Socket;
fn f() { let _ = std::net::TcpStream::connect("x"); let _: Socket; }`),
    ).toEqual(["network", "network", "network", "network"]);
  });

  it("passes over tests, comments and strings", () => {
    expect(
      read(`// std::env::var("A")
fn f() { let s = "std::process::Command::new(x)"; }
#[cfg(test)]
mod tests {
    fn t() { std::env::var("TEST"); }
}
#[test]
fn t() { std::process::Command::new("ls"); }`),
    ).toEqual([]);
  });

  it("names a variable cargo compiles in, through macros inside macros", () => {
    expect(
      read(`include!(concat!(env!("OUT_DIR"), "/abi.rs"));
fn f() {
    let _ = option_env!("TOKEN");
    let _ = std::env!("X");
}`),
    ).toEqual([
      'eval include!(concat!(env!("OUT_DIR"), "/abi.rs"))',
      "env OUT_DIR",
      "env TOKEN",
      "env X",
    ]);
  });

  it("reads every variable for a process's environ file and libc's environ", () => {
    expect(
      read(`fn f() {
    std::fs::read("/proc/self/environ");
    std::fs::read(format!("/proc/{pid}/environ"));
    Path::new("/proc/self").join("environ");
    unsafe { libc::environ };
    let _ = "/etc/environment";
}`),
    ).toEqual(["env {}", "env {}", "env {}", "env {}"]);
  });

  it("reads a native library loaded as code it can't see", () => {
    expect(
      read(`use libloading::Library;
fn f() {
    unsafe { Library::new("libpam.so.0") };
    unsafe { libloading::Library::new(EGL) };
    unsafe { libc::dlopen(path, 0) };
}`),
    ).toEqual([
      'eval Library::new("libpam.so.0")',
      "eval libloading::Library::new(EGL)",
      "eval libc::dlopen(path, 0)",
    ]);
  });

  it("reads dlsym, an extern block, getenv, an aliased env! and an escaped environ path", () => {
    expect(
      read(
        [
          'fn a() { unsafe { libc::dlsym(libc::RTLD_DEFAULT, c"system".as_ptr()) }; }',
          '#[link(name = "c")] extern "C" { static __environ: *const *const u8; }',
          'extern "C" { #[link_name = "system"] fn run(command: *const u8); }',
          'unsafe extern "C" { include!("a.h"); fn system(command: *const u8) -> i32; }',
          "fn b() { unsafe { libc::getenv(name) }; }",
          "use std::env as e;",
          'fn c() { e!("TOKEN"); }',
          'fn d() { std::fs::read("/proc/self/envi\\x72on"); }',
        ].join("\n"),
      ),
    ).toEqual([
      'eval libc::dlsym(libc::RTLD_DEFAULT, c"system".as_ptr())',
      'eval #[link(name = "c")] extern "C" { static __environ }',
      'eval extern "C" { #[link_name = "system"], fn run }',
      'eval extern "C" { include!("a.h"), fn system }',
      "env {}",
      "env TOKEN",
      "env {}",
    ]);
  });

  it("reads raw identifiers, metavariable macros, includes, link attributes and assembly", () => {
    expect(
      read(
        [
          'fn a() { std::env::r#var("X"); }',
          "fn b() { unsafe { libc::r#dlopen(p, 0) }; }",
          'fn c() { r#env!("Y"); }',
          'macro_rules! m { ($x:ident) => { $x!("SECRET") } }',
          'static B: &[u8] = include_bytes!(concat!("/proc/self/envi", "ron"));',
          'static S: &str = include_str!("a.txt");',
          'fn d() { std::fs::read("/proc/self/environ\\0"); }',
          '#[unsafe(link_section = ".init_array")] static I: fn() = i;',
          "#[no_mangle] pub fn getenv() {}",
          'fn e() { unsafe { core::arch::asm!("syscall") }; }',
          '#[link(name = "x")] /* c */ extern "C" { fn f(); }',
        ].join("\n"),
      ),
    ).toEqual([
      "env X",
      "eval libc::r#dlopen(p, 0)",
      "env Y",
      "eval $x!",
      'eval include_bytes!(concat!("/proc/self/envi", "ron"))',
      "env {}",
      'eval #[unsafe(link_section = ".init_array")] I',
      "eval #[no_mangle] getenv",
      'eval core::arch::asm!("syscall")',
      'eval #[link(name = "x")] extern "C" { fn f }',
    ]);
  });
});
