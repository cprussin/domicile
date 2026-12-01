import { describe, expect, it } from "bun:test";

import { packageOf, usesOf } from "./capabilities";

/** Each use `usesOf` finds, as `key entry`. */
const uses = (path: string, line: string): string[] =>
  usesOf(path, line).map((use) =>
    use.key === "network" ? "network" : `${use.key} ${use.entry}`,
  );

describe("usesOf", () => {
  it("names each environment variable a script reads, or {} for one named at run time", () => {
    expect(uses("a.ts", "const home = process.env.HOME;")).toEqual([
      "env HOME",
    ]);
    expect(
      uses("a.ts", 'const a = Bun.env["A_B"] ?? process.env[key];'),
    ).toEqual(["env A_B", "env {}"]);
    expect(uses("a.ts", "spawn(argv, { env: process.env });")).toEqual([
      "env {}",
    ]);
    expect(uses("a.ts", 'import { env } from "node:process";')).toEqual([
      "env {}",
    ]);
  });

  it("names each program a script starts, or {} for one named at run time", () => {
    expect(uses("a.ts", 'Bun.spawn(["git", "status"]);')).toEqual([
      "programs git",
    ]);
    expect(uses("a.ts", 'Bun.spawnSync({ cmd: ["tar", "-x"] });')).toEqual([
      "programs tar",
    ]);
    expect(uses("a.ts", "const p = Bun.spawn([cmd]);")).toEqual([
      "programs {}",
    ]);
    expect(uses("a.ts", "await Bun.$`git log`;")).toEqual(["programs git"]);
    expect(uses("a.ts", "await Bun.$`${tool} log`;")).toEqual(["programs {}"]);
    expect(uses("a.ts", 'import { $ } from "bun";')).toEqual(["programs {}"]);
    expect(uses("a.ts", 'import { spawn } from "node:child_process";')).toEqual(
      ["programs {}"],
    );
    // The SDK's processes start programs as the compositor.
    expect(uses("a.ts", 'domicile.processes.launch(["kitty"]);')).toEqual([
      "programs kitty",
    ]);
    expect(uses("a.ts", "domicile.processes.launch(argv);")).toEqual([
      "programs {}",
    ]);
    expect(
      uses("a.ts", "const { keyboard, processes } = useDomicile();"),
    ).toEqual(["programs {}"]);
    expect(uses("a.ts", "spawnedHost(domicile.processes)")).toEqual([
      "programs {}",
    ]);
    // A type is not a use.
    expect(
      uses("a.ts", 'import type { ChildProcess } from "node:child_process";'),
    ).toEqual([]);
    expect(
      uses("a.ts", 'let c: ReturnType<typeof Bun.spawn<"pipe">>;'),
    ).toEqual([]);
  });

  it("lists each call that runs code from a string by its text, in tests too", () => {
    const line = "const f = new Function(body);";
    expect(uses("a.ts", line)).toEqual([`eval ${line}`]);
    expect(uses("a.test.ts", line)).toEqual([`eval ${line}`]);
    expect(uses("a.ts", "half4 c = content.eval(p);")).toEqual([]);
    expect(uses("a.rs", "Item::Function(f) => f,")).toEqual([]);
  });

  it("lists a global reached by a computed name by its text", () => {
    expect(uses("a.tsx", 'const f = globalThis["fe" + "tch"];')).toEqual([
      'globals const f = globalThis["fe" + "tch"];',
    ]);
  });

  it("reads the network as one thing, wherever it goes", () => {
    expect(uses("a.ts", 'const r = await fetch("https://x.test");')).toEqual([
      "network",
    ]);
    expect(
      uses("a.ts", 'import { createConnection } from "node:net";'),
    ).toEqual(["network"]);
    expect(uses("a.ts", "const f = globalThis.fetch;")).toEqual(["network"]);
    expect(uses("a.ts", "const f = fetch;")).toEqual(["network"]);
    expect(
      uses("a.ts", "const prefetchAll = refetch(x) || query.fetch();"),
    ).toEqual([]);
    expect(uses("a.ts", "await desktop.browser.fetch(url);")).toEqual([
      "network",
    ]);
    expect(uses("a.ts", "    .fetch(TOKEN, {")).toEqual(["network"]);
    // Names that are only text, keys or types are not a use.
    expect(
      uses("a.ts", 'const BUILT_IN = new Set(["http", "ws", "net"]);'),
    ).toEqual([]);
    expect(
      uses("a.ts", 'type F = { browser: Pick<Browser, "fetch"> };'),
    ).toEqual([]);
    expect(uses("a.ts", "  fetch: Fetch,")).toEqual([]);
    expect(uses("a.ts", 'properties: ["WebSocket"],')).toEqual([]);
  });

  it("reads nothing on the website, which never runs on a desktop, but its evals", () => {
    expect(uses("site/src/a.ts", "processes.launch(argv);")).toEqual([]);
  });

  it("reads them in Rust and in the engine's C++ and GN", () => {
    expect(uses("a.rs", 'let v = std::env::var("X");')).toEqual(["env X"]);
    expect(uses("a.rs", "let v = std::env::var(name).ok();")).toEqual([
      "env {}",
    ]);
    expect(uses("a.rs", 'let v = std::env::var("X".to_owned() + y);')).toEqual([
      "env {}",
    ]);
    expect(uses("a.rs", 'Command::new("curl")')).toEqual(["programs curl"]);
    expect(uses("a.rs", "std::process::Command::new(bin)")).toEqual([
      "programs {}",
    ]);
    expect(uses("a.rs", "use std::process::{Command, Stdio};")).toEqual([]);
    expect(uses("a.rs", "use std::process::Command as Run;")).toEqual([
      "programs {}",
    ]);
    expect(uses("a.rs", "use std::net::TcpStream;")).toEqual(["network"]);
    expect(uses("a.rs", "let c = reqwest::Client::new();")).toEqual([
      "network",
    ]);
    expect(
      uses("a.rs", "use std::process::ExitCode; let a: std::net::Ipv4Addr;"),
    ).toEqual([]);
    expect(uses("a.cc", 'auto size = getenv("XCURSOR_SIZE");')).toEqual([
      "env XCURSOR_SIZE",
    ]);
    expect(uses("a.cc", 'env->GetVar("XCURSOR_PATH"),')).toEqual([
      "env XCURSOR_PATH",
    ]);
    expect(uses("a.cc", "base::LaunchProcess(argv, options);")).toEqual([
      "programs {}",
    ]);
    expect(
      uses(
        "a.cc",
        '#include "services/network/public/cpp/simple_url_loader.h"',
      ),
    ).toEqual(["network"]);
    expect(uses("BUILD.gn", '    "//net",')).toEqual(["network"]);
  });

  it("reads nothing in a comment line", () => {
    expect(uses("a.ts", "  // fetch the page, then spawn the helper")).toEqual(
      [],
    );
    expect(uses("a.rs", "    /// Opens a TcpStream to the relay.")).toEqual([]);
    expect(uses("a.ts", "   * process.env is read once.")).toEqual([]);
  });

  it("reads nothing but evals in tests, and nothing in docs and other files", () => {
    expect(uses("a.test.ts", "fetch(x)")).toEqual([]);
    expect(uses("pkg/tests/a.rs", "use std::net::TcpStream;")).toEqual([]);
    expect(uses("README.md", "fetch(x)")).toEqual([]);
  });
});

describe("packageOf", () => {
  it("is the nearest directory with a package.json or a Cargo.toml", () => {
    const roots = [
      "platform/agents/mcp",
      "platform/core/engine",
      "shells/manganese/shell",
    ];
    expect(packageOf("platform/agents/mcp/src/web.rs", roots)).toBe(
      "platform/agents/mcp",
    );
    expect(packageOf("platform/core/engine/src/net/x.cc", roots)).toBe(
      "platform/core/engine",
    );
    expect(packageOf("tools/x.ts", roots)).toBe(".");
  });
});
