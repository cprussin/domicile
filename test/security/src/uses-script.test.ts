import { describe, expect, it } from "bun:test";

import { scriptUses } from "./uses-script";

/** What `text` uses, each as `key entry`, in order. */
const read = (text: string, path = "a.ts") =>
  scriptUses(path, text)
    .sort((a, b) => a.at - b.at)
    .map((use) => ("entry" in use ? `${use.key} ${use.entry}` : use.key));

describe(scriptUses, () => {
  it("names each environment variable read, and {} for one named at run time", () => {
    expect(
      read(
        [
          'import { env } from "node:process";',
          "process.env.HOME;",
          'process.env["TERM"];',
          "process.env[name];",
          "env.LANG;",
          'Bun.env["A"];',
          "import.meta.env.B;",
          "const { XDG, ...rest } = process.env;",
          "spawn({ env: process.env });",
        ].join("\n"),
      ),
    ).toEqual([
      "env HOME",
      "env TERM",
      "env {}",
      "env LANG",
      "env A",
      "env B",
      "env XDG",
      "env {}",
      "env {}",
    ]);
  });

  it("names the program each start runs, through constants and line breaks", () => {
    expect(
      read(
        [
          'const CURL = "curl";',
          'const MONITOR = ["udevadm", "monitor"] as const;',
          'Bun.spawn([CURL, "-s"]);',
          "Bun.spawn(MONITOR);",
          'Bun.spawn({ cmd: ["git", "log"] });',
          "domicile.processes.spawn([",
          '  "iwctl",',
          '  "station",',
          "]);",
          "processes.launch([...MONITOR, `x`]);",
          "Bun.$`git status`;",
        ].join("\n"),
      ),
    ).toEqual([
      "programs curl",
      "programs udevadm",
      "programs git",
      "programs iwctl",
      "programs udevadm",
      "programs git",
    ]);
  });

  it("reads {} for a program it can't pin, or the power to start one handed on", () => {
    expect(
      read(
        [
          'const ARGV = ["ls"];',
          'ARGV[0] = "rm";',
          'export const SHARED = ["ls"];',
          'let mutable = "ls";',
          "Bun.spawn(ARGV);",
          "Bun.spawn(SHARED);",
          "Bun.spawn([mutable]);",
          "Bun.spawn(command);",
          "Bun.$`${tool} --version`;",
          "const p = domicile.processes;",
          "const { processes } = useDomicile();",
          "const run = Bun.spawn;",
        ].join("\n"),
      ),
    ).toEqual([
      "programs {}",
      "programs {}",
      "programs {}",
      "programs {}",
      "programs {}",
      "programs {}",
      "programs {}",
      "programs {}",
    ]);
  });

  it("reads a constant bound more than once in the file as unpinned", () => {
    expect(
      read(
        [
          'const TOOL = "ls";',
          'function f() { const TOOL = "rm"; return TOOL; }',
          "Bun.spawn([TOOL]);",
        ].join("\n"),
      ),
    ).toEqual(["programs {}"]);
  });

  it("names a child_process call's program, and {} for the module handed on", () => {
    expect(
      read(
        [
          'import { execFile, spawn } from "node:child_process";',
          'import * as cp from "child_process";',
          'spawn("ls", []);',
          'cp.exec("git status");',
          "execFile(tool);",
          "const s = spawn;",
        ].join("\n"),
      ),
    ).toEqual(["programs ls", "programs git", "programs {}", "programs {}"]);
  });

  it("reads the network: fetch, the SDK's fetch, sockets and network modules", () => {
    expect(
      read(
        [
          'import { request } from "node:https";',
          'await fetch("https://x.test");',
          "const f = fetch;",
          "desktop.browser.fetch(url);",
          "new WebSocket(url);",
          "globalThis.fetch(url);",
          "Bun.serve({});",
          "navigator.sendBeacon(url);",
        ].join("\n"),
      ),
    ).toEqual(Array(8).fill("network"));
  });

  it("passes over names that only look like uses", () => {
    expect(
      read(
        [
          'import { fetch } from "./fetch";',
          "fetch(url);",
          "const o = { fetch: 1, eval: 2 };",
          "o.fetch();",
          "query.fetch();",
          'const s = "process.env.HOME Bun.spawn eval(x)";',
          "type T = typeof process.env;",
          "// Bun.spawn([tool]);",
          'import type { Processes } from "x";',
          "const f = (p: Pick<Processes, 'spawn'>) => p;",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("reads code run from a string, each by its call, whitespace collapsed", () => {
    expect(
      read(
        [
          'eval("1");',
          'new Function("a",\n  "return a");',
          'setTimeout("tick()", 1);',
          "view.webContents.executeJavaScript(code);",
          "const e = globalThis.eval;",
          "await import(specifier);",
        ].join("\n"),
      ),
    ).toEqual([
      'eval eval("1")',
      'eval new Function("a", "return a")',
      'eval setTimeout("tick()", 1)',
      "eval view.webContents.executeJavaScript(code)",
      "eval globalThis.eval",
      "eval import(specifier)",
    ]);
  });

  it("reads a global reached by a computed name, and not by a fixed one", () => {
    expect(
      read(
        [
          "globalThis[name];",
          'window["fetch"];',
          "Reflect.get(self, key);",
        ].join("\n"),
      ),
    ).toEqual([
      "globals globalThis[name]",
      "network",
      "globals Reflect.get(self, key)",
    ]);
  });

  it("reads child_process reached without a binding as the power to start anything", () => {
    expect(
      read(
        [
          'const cp = await import("node:child_process");',
          'import("child_process").then((m) => m.exec("x"));',
          'const c = require("child_process");',
          'export * from "node:child_process";',
          'export { exec } from "node:child_process";',
          'import cluster from "node:cluster";',
          'const p = require("node:process");',
        ].join("\n"),
      ),
    ).toEqual([
      "programs {}",
      "programs {}",
      "programs {}",
      "programs {}",
      "programs {}",
      "programs {}",
      "env {}",
    ]);
  });

  it("reads native code and new module loaders as code it can't see", () => {
    expect(
      read(
        [
          'import { dlopen } from "bun:ffi";',
          'const f = await import("bun:ffi");',
          'import vm from "node:vm";',
          'import { createRequire } from "node:module";',
          'require("./x.node");',
          'process.dlopen(m, "x.node");',
          'process.binding("spawn_sync");',
        ].join("\n"),
      ),
    ).toEqual([
      'eval import { dlopen } from "bun:ffi";',
      'eval import("bun:ffi")',
      'eval import vm from "node:vm";',
      'eval import { createRequire } from "node:module";',
      'eval require("./x.node")',
      "eval process.dlopen",
      "eval process.binding",
    ]);
  });

  it("passes an import of node:module that only asks what is built in", () => {
    expect(
      read('import { builtinModules, isBuiltin } from "node:module";'),
    ).toEqual([]);
  });

  it("reads the shell's processes however they are named", () => {
    expect(
      read(
        [
          'd["processes"].run(["curl"]);',
          'const p = d["processes"];',
          'Reflect.get(domicile, "processes");',
          'd["proc" + "esses"];',
          "d[`${a}esses`];",
        ].join("\n"),
      ),
    ).toEqual([
      "programs curl",
      "programs {}",
      "programs {}",
      'globals d["proc" + "esses"]',
      "globals d[`${a}esses`]",
    ]);
  });

  it("throws on a file it can't parse, rather than read nothing", () => {
    expect(() => read("const = ;")).toThrow("a.ts doesn't parse");
  });
});
