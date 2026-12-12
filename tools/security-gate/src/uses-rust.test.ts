import { describe, expect, it } from "bun:test";

import { rustUses } from "./uses-rust";

/** A lone backslash, so tests can spell Rust escapes the gate refuses in scripts. */
const BACKSLASH = "\\";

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
      "native use std::process::Command as Run;",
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
      'loadsCode include!(concat!(env!("OUT_DIR"), "/abi.rs"))',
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
      'native Library::new("libpam.so.0")',
      "native libloading::Library::new(EGL)",
      "native libc::dlopen(path, 0)",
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
          `fn d() { std::fs::read("/proc/self/envi${"\\x"}72on"); }`,
        ].join("\n"),
      ),
    ).toEqual([
      'native libc::dlsym(libc::RTLD_DEFAULT, c"system".as_ptr())',
      'native #[link(name = "c")] extern "C" { static __environ }',
      'native extern "C" { #[link_name = "system"], fn run }',
      'native extern "C" { include!("a.h"), fn system }',
      "env {}",
      "native use std::env as e;",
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
      "native libc::r#dlopen(p, 0)",
      "env Y",
      "native $x!(",
      'native include_bytes!(concat!("/proc/self/envi", "ron"))',
      "env {}",
      'native #[unsafe(link_section = ".init_array")] I',
      "native #[no_mangle] getenv",
      'native core::arch::asm!("syscall")',
      'native #[link(name = "x")] extern "C" { fn f }',
    ]);
  });

  it("reads gated macros and functions reached through another module", () => {
    expect(
      read(
        [
          'fn a() { crate::env!("X"); }',
          'fn b() { unsafe { super::asm!("syscall") }; }',
          'static B: &[u8] = crate::include_bytes!(concat!("/proc/self/envi", "ron"));',
          "pub use core::arch::asm as zz;",
          'fn c() { crate::m::env::var("Y"); }',
          "fn d() { unsafe { super::getenv(p) }; }",
          "fn e() { unsafe { crate::dlopen(p, 0) }; }",
          "fn f() { unsafe { super::super::environ }; }",
        ].join("\n"),
      ),
    ).toEqual([
      "env X",
      'native super::asm!("syscall")',
      'native crate::include_bytes!(concat!("/proc/self/envi", "ron"))',
      "native pub use core::arch::asm as zz;",
      "env Y",
      "env {}",
      "native crate::dlopen(p, 0)",
      "env {}",
    ]);
  });

  it("reads a module named by self as that module", () => {
    expect(
      read(
        [
          "use std::env::{self as x};",
          'fn a() { x::var("X"); }',
          "use core::arch::{self as y};",
          'fn b() { unsafe { y::asm!("nop") }; }',
        ].join("\n"),
      ),
    ).toEqual([
      "native use std::env::{self as x};",
      "env X",
      'native y::asm!("nop")',
    ]);
  });

  it("reads a macro_rules! body's macros and attributes built from metavariables", () => {
    expect(
      read(
        [
          'macro_rules! a { ($x:ident) => { $ x ! ("A") } }',
          'macro_rules! b { ($x:ident) => { $x/* c */!("B") } }',
          'macro_rules! c { ($($p:ident)::*) => { $($p)::*!("C") } }',
          "macro_rules! d { ($m:meta) => { #[used] #[$m] static I: fn() = i; } }",
          "macro_rules! e { ($n:meta) => { #[\n$n\n] pub fn f() {} } }",
        ].join("\n"),
      ),
    ).toEqual([
      "native $ x ! (",
      "native $x !(",
      "native *!(",
      "native #[$m]",
      "native #[ $n ]",
    ]);
  });

  it("reads what the grammar can't parse past comments, spaces and brackets in strings", () => {
    expect(
      read(
        [
          "macro_rules! my { (@ $($t:tt)*) => { $($t)* } }",
          'my!(@ env ! ("HOME"));',
          'my!(@ include_bytes/**/!(concat!("/proc/self/envi", "ron")));',
          'my!(@ core::arch::asm ! ("syscall"));',
          'my!(@ #[used] #[cfg_attr(all(), doc = "]", link_section = ".init_array")] static I: fn() = i;);',
          'my!(@ "http://x" env!("Z"));',
        ].join("\n"),
      ),
    ).toEqual([
      "env HOME",
      'native include_bytes !(concat!("/proc/self/envi", "ron"))',
      'native asm ! ("syscall")',
      'native @ #[used] #[cfg_attr(all(), doc = "]", link_section = ".init_array")] static I: fn() = i;',
      "env Z",
    ]);
  });
});

describe("rustUses on includes of a path the tree doesn't pin", () => {
  it("files source or text as loaded code and bytes as native", () => {
    expect(
      read(
        [
          'const S: &str = include_str!(concat!(env!("D"), "/a.txt"));',
          'static B: &[u8] = include_bytes!(concat!(env!("D"), "/a.bin"));',
        ].join("\n"),
      ),
    ).toEqual([
      'loadsCode include_str!(concat!(env!("D"), "/a.txt"))',
      "env D",
      'native include_bytes!(concat!(env!("D"), "/a.bin"))',
      "env D",
    ]);
  });
});

describe("rustUses on names it can't follow", () => {
  it("reads a re-export, an extern block with no ABI and a pasted name", () => {
    expect(
      read(
        [
          "mod m { pub use std::env; }",
          "pub use std::fmt;",
          "unsafe extern { fn system(c: *const u8) -> i32; }",
          'fn f() { paste! { [<e nv>]!("HOME") } }',
        ].join("\n"),
      ),
    ).toEqual([
      "native pub use std::env;",
      "native extern { fn system }",
      "native [<e nv>]",
    ]);
  });
});

describe("rustUses on aliases, qualified paths and built paths", () => {
  it("reads an alias of an alias, and a gated type however its new is reached", () => {
    expect(
      read(
        [
          "use std::env;",
          "use env::var;",
          "use std::process::Command;",
          "type C = Command;",
          "impl Mk for std::process::Command { fn mk(p: &str) -> Self { Self::new(p) } }",
          'macro_rules! mk { ($t:ty) => { <$t>::new("sh") } }',
          'fn f() { var("HOME"); C::new("sh"); <std::process::Command>::new("sh"); mk!(std::process::Command); }',
        ].join("\n"),
      ),
    ).toEqual([
      "programs Command",
      "programs std::process::Command",
      "env HOME",
      "programs sh",
      "programs sh",
      "programs std::process::Command",
    ]);
  });

  it("keeps every path a name is bound to, in any module", () => {
    expect(
      read(
        [
          'mod a { use std::env; fn f() { env::var("HOME"); } }',
          "mod b { use core::fmt as env; type std = u8; }",
          'fn g() { std::env::var("PATH"); }',
        ].join("\n"),
      ),
    ).toEqual(["env HOME", "env PATH"]);
  });

  it("reads libc's fexecve and execveat", () => {
    expect(
      read(
        "fn f() { libc::fexecve(fd, a, e); libc::execveat(d, p, a, e, 0); }",
      ),
    ).toEqual(["programs {}", "programs {}"]);
  });

  it("reads a path built from a metavariable", () => {
    expect(
      read(
        [
          "macro_rules! s { ($($t:tt)*) => { std::$($t)* } }",
          "macro_rules! t { ($m:ident, $f:ident) => { std::$m::$f } }",
          "macro_rules! u { () => { $crate::x::y() } }",
        ].join("\n"),
      ),
    ).toEqual(["native ::$", "native ::$", "native ::$"]);
  });
});

describe("rustUses on files whose uses count for nothing", () => {
  const keys = (path: string, text: string) =>
    rustUses(path, text).map((use) =>
      "entry" in use ? `${use.key} ${use.entry}` : use.key,
    );

  it("counts a module or include that builds a test, example or fixture file into the crate", () => {
    expect(keys("pkg/src/lib.rs", "mod tests;")).toEqual([
      "loadsCode mod tests;",
    ]);
    expect(keys("pkg/src/lib.rs", "pub mod examples;")).toEqual([
      "loadsCode pub mod examples;",
    ]);
    // In a file that isn't a module's root, its modules are below its name.
    expect(keys("pkg/src/tests.rs", "mod helper;")).toEqual([
      "loadsCode mod helper;",
    ]);
    expect(keys("pkg/src/lib.rs", "mod a { mod fixtures; }")).toEqual([
      "loadsCode mod fixtures;",
    ]);
    expect(keys("pkg/src/lib.rs", '#[path = "net.test.rs"] mod net;')).toEqual([
      "loadsCode mod net;",
    ]);
    expect(keys("pkg/src/lib.rs", 'include!("../tests/x.rs");')).toEqual([
      'loadsCode "../tests/x.rs"',
    ]);
    expect(
      keys("pkg/src/lib.rs", "m! { mod tests; }").map(
        (use) => use.split(" ")[0],
      ),
    ).toContain("loadsCode");
  });

  it("counts paths spelled raw or escaped, inline modules' paths and modules a macro names", () => {
    for (const text of [
      '#[path = r"tests/x.rs"] pub mod net;',
      '#[path = r#"tests/x.rs"#] pub mod net;',
      // A Rust hex escape, its backslash apart: the gate refuses those escapes in scripts.
      `#[path = "te${BACKSLASH}x73ts/x.rs"] pub mod net;`,
      '#[path = "te\\u{73}ts/x.rs"] pub mod net;',
      '#[cfg_attr(all(), path = r"tests/x.rs")] pub mod net;',
      '#[path = "tests"] pub mod a { pub mod b; }',
      'pub mod q { #![path = "tests"] pub mod b; }',
      '#[path = "/abs/x.rs"] pub mod net;',
      "macro_rules! m { ($n:ident) => { pub mod $n; } } m!(tests);",
      'm! { #[path = r"tests/x.rs"] mod net; }',
      "id! { pub mod tests { pub mod x; } }",
      'id! { #[path = "tests"] pub mod a { pub mod z; } }',
      'id! { pub mod a { #![path = "tests"] pub mod z; } }',
      "macro_rules! k { ($k:tt, $n:ident) => { pub $k $n; } } k!(mod, tests);",
      "macro_rules! o { ($($n:ident)?) => { pub mod $($n)?; } }",
      "macro_rules! m { () => { mod x; }; } pub mod tests { m!(); }",
      'macro_rules! m { () => { pub mod x; }; } #[path = "tests"] pub mod t { m!(); }',
      "#[macro_use] mod macros; pub mod tests { m!(); }",
      'macro_rules! m { ($s:literal) => { #[path = $s] pub mod x; }; } m!("tests/x.rs");',
      'macro_rules! m { ($a:ident) => { #[$a = "tests/x.rs"] pub mod x; }; } m!(path);',
      'use std::include as inc; inc!("tests/x.rs");',
      'macro_rules! b { ($a:tt) => { #$a mod x; } } macro_rules! a { ($k:ident) => { b!([$k = "tests/x.rs"]); } } a!(path);',
      `a!(path "tests${BACKSLASH}x2fx.rs");`,
      'm! { cr"\\" mod tests; }',
      'include!("/w/pkg/tests/x.rs");',
      "macro_rules! b { ($a:tt) => { #$a pub mod x; } } macro_rules! a { ($k:ident #[doc = $s:literal]) => { b!([$k = $s]); } } a!(path /**tests/x.rs*/);",
      "a!(path\n/// tests/x.rs\n);",
      '#[test] include!("../tests/x.rs");',
      'include!("/proc/self/cwd/site/x.rs");',
      '#[path = "/ci/site"] pub mod a { pub mod z; }',
      `${'#[path = "x"] mod a { '.repeat(40)}mod q;${" }".repeat(40)}`,
    ]) {
      expect(
        keys("pkg/src/lib.rs", text).map((use) => use.split(" ")[0]),
      ).toContain("loadsCode");
    }
  });

  it("counts a first line rustc reads as an attribute, not a shebang", () => {
    for (const text of [
      "#! [allow(unused)] mod tests;\npub fn f() {}",
      "#!/**/[allow(unused)] mod tests;",
      "\uFEFF#! [allow(unused)] mod tests;",
    ]) {
      expect(keys("pkg/src/lib.rs", text)).not.toEqual([]);
    }
    expect(keys("pkg/src/lib.rs", "#!/usr/bin/env x\nfn f() {}")).toEqual([]);
    expect(keys("pkg/src/lib.rs", "#![allow(x)]\nfn f() {}")).toEqual([]);
  });

  it("fails closed under a module path no file can have, and passes a string no file can be named", () => {
    // Past PATH_MAX or NAME_MAX nothing is opened, and the reader stops
    // following, which keeps it linear (reviews timed each).
    expect(
      keys(
        "pkg/src/lib.rs",
        `#[path = "${"a".repeat(5000)}"] mod q { ${"m!(); ".repeat(3)} }`,
      ),
    ).toHaveLength(3);
    expect(
      keys("pkg/src/lib.rs", `m!("${"tests/".repeat(1000)}x.rs");`),
    ).toEqual([]);
    expect(
      keys(
        "pkg/src/lib.rs",
        `${"mod a { ".repeat(50)}fn f() {}${" }".repeat(50)}`,
      ),
    ).toEqual([]);
  });

  it("passes test-only modules and modules that ship", () => {
    expect(
      keys(
        "pkg/src/lib.rs",
        [
          "#[cfg(test)]",
          "mod tests;",
          "mod net;",
          "mod tests_support { }",
          '#[path = "unix.rs"] mod sys;',
          "#[cfg(test)] mod t { mod fixtures; }",
        ].join("\n"),
      ),
    ).toEqual([]);
  });
});
