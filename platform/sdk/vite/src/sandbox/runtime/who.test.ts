import { describe, expect, it } from "bun:test";

import { SANDBOX_UNIT } from "../attribution";
import { unit } from "./unit.fixture";
import type { Site } from "./who";
import { callingUnit, runningUnit } from "./who";

const BASE = "domicile://shell/";
const UNITS = [unit("a"), unit("b")];

/** A file whose line 1 is the sandbox's, 2 is `a`'s and 3 is `b`'s. */
const FILES = { "shell.js": [1, 1, SANDBOX_UNIT, 2, 1, 0, 3, 1, 1] };

const at = (
  line: number | null,
  {
    file = `${BASE}shell.js`,
    isAsync = false,
  }: { readonly file?: string | null; readonly isAsync?: boolean } = {},
): Site => ({
  getColumnNumber: () => (line === null ? null : 1),
  getFileName: () => file,
  getLineNumber: () => line,
  isAsync: () => isAsync,
});

const ATTRIBUTION = { commonJs: {}, files: FILES, units: UNITS };

const NATIVE = at(null, { file: null });

const running = (...sites: readonly Site[]) =>
  runningUnit(sites, ATTRIBUTION, BASE).name;

describe(runningUnit, () => {
  it("is the innermost package's", () => {
    expect(running(at(3), at(2))).toBe("b");
  });

  it("is the caller's for the sandbox's own code and the language's", () => {
    expect(running(at(1), NATIVE, at(1), at(2), at(3))).toBe("a");
  });

  // It waits for the code that runs, and doesn't run.
  it("is none's that only awaits", () => {
    expect(running(at(2, { isAsync: true }), at(3))).toBe("b");
  });

  it("is nobody's with no package on the stack", () => {
    expect(running()).toBe("code no package owns");
    expect(running(at(1), NATIVE)).toBe("code no package owns");
  });

  // As a second copy of the bundle, loaded by another address.
  it("is nobody's in a file the build didn't write", () => {
    for (const file of [
      `${BASE}shell.js?2`,
      `${BASE}toString`,
      "blob:x",
      "https://elsewhere.test/shell.js",
    ]) {
      expect(running(at(2, { file }), at(3))).toBe("code no package owns");
    }
  });
});

describe(callingUnit, () => {
  const calling = (...sites: readonly Site[]) =>
    callingUnit(sites, ATTRIBUTION, BASE).name;

  it("is the unit whose code calls the sandbox's", () => {
    expect(calling(at(1), at(1), at(2), at(3))).toBe("a");
  });

  // As `Reflect.set` does for whoever was handed it.
  it("is nobody's where the language's own code does", () => {
    expect(calling(at(1), NATIVE, at(2))).toBe("code no package owns");
    expect(calling(at(1))).toBe("code no package owns");
  });
});
