import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";

/** What `call` of process-names.sh says of a program and its command line. */
const named = (call: string, program: string, ...args: string[]): string =>
  spawnSync(
    "bash",
    [
      "-euo",
      "pipefail",
      "-c",
      `. "$0"; ${call} "$1" "$2"`,
      new URL("../vm/process-names.sh", import.meta.url).pathname,
      program,
      args.join(" "),
    ],
    { encoding: "utf8" },
  ).stdout.trimEnd();

const HOST = [
  "/nix/store/a-domicile/libexec/domicile/engine/chrome",
  "--import=/nix/store/a-domicile/workspace/platform/core/sandbox/dist/loader.js",
];
const MAIN = "/nix/store/a-domicile/workspace/electron/src/main.ts";
const CHILD =
  "/nix/store/a-domicile/workspace/electron/src/utility-process-child.ts";
const VSCODE = "/nix/store/b-vscodium/lib/vscode/resources";

test("an Electron host is named by its script and app, not the engine", () => {
  const slack = [...HOST, MAIN, "/nix/store/c-slack/lib/slack/resources", "-s"];
  expect(named("process_name", "node-MainThread", ...slack)).toBe(
    "electron-host[main.ts:slack]",
  );
  expect(named("thread_owner", "chrome", ...slack)).toBe(
    "electron-host[slack]",
  );
});

test("a process an Electron host starts is named by what it runs", () => {
  expect(
    named("process_name", "chrome", ...HOST, `${VSCODE}/app/tsserver.js`),
  ).toBe("electron-host[tsserver.js:codium]");
  expect(
    named(
      "process_name",
      "chrome",
      ...HOST,
      CHILD,
      `${VSCODE}/app/extensionHostProcess.js`,
      "x",
    ),
  ).toBe("electron-host[node-service:extensionHostProcess.js:codium]");
});

test("the engine's own processes keep Chromium's types", () => {
  const network = [
    "/nix/store/a-domicile/engine/chrome",
    "--type=utility",
    "--utility-sub-type=network.mojom.NetworkService",
  ];
  expect(named("process_name", "chrome", ...network)).toBe(
    "chrome[utility:network.mojom.NetworkService]",
  );
  expect(named("thread_owner", "chrome", ...network)).toBe("chrome[utility]");
  expect(named("process_name", "chrome", HOST[0] ?? "")).toBe("chrome");
});

test("Bun is named by its script", () => {
  expect(
    named("process_name", "bun", "bun", "/nix/store/a/desktop-services.ts"),
  ).toBe("bun[desktop-services.ts]");
  expect(named("thread_owner", "bun", "bun", "/nix/store/a/x.ts")).toBe("bun");
});

test("the editor's processes are its scripts, or Chromium's types", () => {
  expect(
    named(
      "editor_process",
      "chrome",
      ...HOST,
      `${VSCODE}/app/tsserver.js`,
      "--serverMode",
    ),
  ).toBe("electron-host tsserver.js");
  expect(
    named(
      "editor_process",
      "chrome",
      ...HOST,
      CHILD,
      `${VSCODE}/app/extensionHostProcess.js`,
    ),
  ).toBe("electron-host node-service:extensionHostProcess.js");
  expect(
    named(
      "editor_process",
      "codium",
      `${VSCODE}/../codium`,
      "--type=utility",
      "--utility-sub-type=node.mojom.NodeService",
    ),
  ).toBe("codium[node.mojom.NodeService]");
  expect(
    named(
      "editor_process",
      "codium",
      `${VSCODE}/../codium`,
      `${VSCODE}/app/tsserver.js`,
    ),
  ).toBe("codium tsserver.js");
});
