// Every Electron API a preload can reach that the engine's preload doesn't
// do yet, measured on the engine's own bootstrap (kBootstrap in
// electron_preload.cc, run here with stand-ins for its natives) and held
// against `preload-coverage.json`, as coverage.test.ts holds the main
// process: `UPDATE_COVERAGE=1 bun test coverage` updates the list. A gap is
// "absent" (an app finds undefined) or "unsupported" (it throws that it
// doesn't work on Domicile yet). See "Every API" in
// docs/architecture/ELECTRON-APPS.md.

import { describe, expect, it } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { z } from "zod";
import {
  ELECTRON_PRELOAD,
  ELECTRON_PRELOAD_PROCESS,
} from "../electron/surface.ts";
import { runBootstrap } from "./preload-bootstrap.ts";
import { CONSTANT, decidedStubs } from "./stubs.ts";

const COVERAGE = join(import.meta.dir, "preload-coverage.json");
/**
 * What electron.d.ts puts on `process` that a renderer on Linux doesn't
 * have in Electron either, with why.
 */
const NOT_IN_A_RENDERER: Record<string, string> = {
  chrome: "it is process.versions.chrome, checked below",
  defaultApp: "only the main process has it",
  electron: "it is process.versions.electron, checked below",
  mas: "undefined outside Mac App Store builds",
  noAsar: "Node's switch; a sandboxed preload has no Node, as in Electron",
  noDeprecation: "Node's switch; a sandboxed preload has no Node",
  parentPort: "only a utility process has it",
  throwDeprecation: "Node's switch; a sandboxed preload has no Node",
  traceDeprecation: "Node's switch; a sandboxed preload has no Node",
  traceProcessWarnings: "Node's switch; a sandboxed preload has no Node",
  windowsStore: "undefined outside Windows Store builds",
};

/** What a preload's `process` has from Node, in Electron's sandbox too. */
const FROM_NODE = ["arch", "argv", "env", "execPath", "platform", "versions"];

/** An object's members, as the walk reads them. */
const Members = z.record(z.string(), z.unknown());

/** What a sandboxed preload is handed: its electron module and process. */
const PreloadGot = z.object({
  electron: z.record(z.string(), Members),
  process: Members.and(z.object({ versions: Members })),
});

/** What a preload gets from the bootstrap: its electron and its process. */
const preloadGets = async () => {
  const got: unknown[] = [];
  await runBootstrap((require, process) => {
    got.push({ electron: require("electron"), process });
  });
  if (got.length !== 1) {
    throw new Error(`the bootstrap ran the preload ${got.length} times`);
  }
  return PreloadGot.parse(got[0]);
};

/** A Node EventEmitter's methods, which `process` and `ipcRenderer` have. */
const EVENT_EMITTER = [
  "addListener",
  "emit",
  "eventNames",
  "getMaxListeners",
  "listenerCount",
  "listeners",
  "off",
  "on",
  "once",
  "prependListener",
  "prependOnceListener",
  "rawListeners",
  "removeAllListeners",
  "removeListener",
  "setMaxListeners",
];

const UNSUPPORTED = /does not work on Domicile yet/;

describe("Electron preload coverage", () => {
  it("is what preload-coverage.json lists", async () => {
    const { electron, process } = await preloadGets();
    const gaps: string[] = [];
    const stubs: string[] = [];
    const walk =
      (owner: string, value: Record<string, unknown> | undefined) =>
      (name: string) => {
        const member = value?.[name];
        if (member === undefined) {
          gaps.push(`${owner}.${name} absent`);
        } else if (typeof member === "function") {
          const source = Function.prototype.toString.call(member);
          if (UNSUPPORTED.test(source)) {
            gaps.push(`${owner}.${name} unsupported`);
          } else if (CONSTANT.test(source)) {
            stubs.push(`preload ${owner}.${name}`);
          }
        }
      };
    for (const [name, { methods, properties }] of Object.entries(
      ELECTRON_PRELOAD,
    )) {
      if (electron[name] === undefined) {
        gaps.push(`${name} absent`);
      } else {
        [...methods, ...properties].forEach(walk(name, electron[name]));
      }
    }
    [
      ...ELECTRON_PRELOAD_PROCESS.methods,
      ...ELECTRON_PRELOAD_PROCESS.properties,
      ...FROM_NODE,
      ...EVENT_EMITTER,
    ]
      .filter((name) => !(name in NOT_IN_A_RENDERER))
      .forEach(walk("process", process));
    ["chrome", "electron"].forEach(walk("process.versions", process.versions));
    EVENT_EMITTER.forEach(walk("ipcRenderer", electron.ipcRenderer));
    gaps.sort();

    // biome-ignore lint/style/noProcessEnv: how a developer updates the list
    if (env.UPDATE_COVERAGE === "1") {
      await writeFile(COVERAGE, `${JSON.stringify(gaps, null, 2)}\n`);
    }
    expect(gaps).toEqual(JSON.parse(await readFile(COVERAGE, "utf8")));
    const decided = await decidedStubs(true);
    expect(stubs.sort()).toEqual([...decided.lies, ...decided.honest].sort());
  });
});

describe("a sandboxed preload's process", () => {
  it("emits loaded, document-start and document-end, as Electron's does", async () => {
    const heard: string[] = [];
    const Listen = z.custom<(name: string, listener: () => void) => unknown>(
      (value) => typeof value === "function",
    );
    const Emitter = z.object({ on: Listen, once: Listen });
    const calls = await runBootstrap((_require, process) => {
      // Slack's preload sets up its window here, and throws without `on`.
      const emitter = Emitter.parse(process);
      emitter.once("loaded", () => heard.push("loaded"));
      emitter.on("document-start", () => heard.push("document-start"));
      emitter.on("document-end", () => heard.push("document-end"));
    });
    // The preload runs at document start, before the page's scripts.
    expect(heard).toEqual(["loaded", "document-start"]);
    calls.documentEnd();
    expect(heard).toEqual(["loaded", "document-start", "document-end"]);
  });
});
