import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { checkFiles } from "./check-files";

const made = (): string => {
  const directory = mkdtempSync(path.join(tmpdir(), "made-"));
  mkdirSync(path.join(directory, "assets"));
  writeFileSync(path.join(directory, "assets", "shell.js"), "");
  return directory;
};

describe(checkFiles, () => {
  it("takes files, in directories too", () => {
    expect(() => checkFiles(made())).not.toThrow();
  });

  it("refuses a pipe, whose reader would wait for good", () => {
    const directory = made();
    const pipe = path.join(directory, "assets", "options.json");
    spawnSync("mkfifo", [pipe]);
    expect(() => checkFiles(directory)).toThrow(`left ${pipe}`);
    expect(() => checkFiles(pipe)).toThrow("not a file");
  });

  it("refuses a link", () => {
    const directory = made();
    symlinkSync("/etc/hostname", path.join(directory, "shell.js"));
    expect(() => checkFiles(directory)).toThrow("not a file");
  });
});
