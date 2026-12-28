import { describe, expect, it } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { moveInto } from "./pinned-package";

const project = (directory: string, version: string): string => {
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, "bun.lock"), version);
  return directory;
};

const versionIn = (directory: string): string =>
  readFileSync(path.join(directory, "bun.lock"), "utf8");

describe("moveInto", () => {
  it("takes the old project away whole, as a half-deleted one would pass for it", () => {
    const cache = mkdtempSync(path.join(tmpdir(), "move-"));
    const old = project(path.join(cache, "packages/oak"), "1");
    const scratch = path.join(cache, "step");
    const made = project(path.join(scratch, "project"), "2");
    moveInto(made, old);
    expect(versionIn(old)).toBe("2");
    expect(existsSync(made)).toBe(false);
    expect(versionIn(path.join(scratch, "old"))).toBe("1");
  });
});
