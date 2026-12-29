import { describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { sweepScratch, withScratch } from "./scratch";

const newCache = (): string => mkdtempSync(path.join(tmpdir(), "scratch-"));

/** The id of a process that ended. */
const ended = (): number => Bun.spawnSync(["true"]).pid;

describe("sweepScratch", () => {
  it("deletes what a builder that was killed left, and nothing else", async () => {
    const cache = newCache();
    const left = path.join(cache, `step-${ended()}-aBcDeF`);
    mkdirSync(left);
    writeFileSync(path.join(left, "half"), "ha");
    mkdirSync(path.join(cache, "packages"));
    await withScratch(cache, (scratch) => {
      sweepScratch(cache);
      expect(readdirSync(cache).sort()).toEqual([
        "packages",
        path.basename(scratch),
      ]);
      return Promise.resolve();
    });
    expect(readdirSync(cache)).toEqual(["packages"]);
  });

  it("has nothing to do before there is a cache", () => {
    expect(() => {
      sweepScratch(path.join(newCache(), "none"));
    }).not.toThrow();
  });
});
