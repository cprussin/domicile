import { describe, expect, it } from "bun:test";

import type { Policy } from "./policy";
import { useFindings } from "./use-findings";
import type { PlacedUse } from "./uses";

const roots = ["pkg"];

const env = (path: string, entry: string, line = 1): PlacedUse => ({
  at: 0,
  entry,
  key: "env",
  line,
  path,
  text: "",
});

const rules = (uses: readonly PlacedUse[], policy: Policy) =>
  useFindings(uses, roots, policy).map(
    ({ rule, subject }) => `${rule} ${subject}`,
  );

describe("useFindings", () => {
  it("refuses a use its package's policy doesn't list", () => {
    expect(rules([env("pkg/a.ts", "HOME")], {})).toEqual([
      "new-env pkg env HOME",
    ]);
    expect(
      rules([env("pkg/a.ts", "HOME")], {
        pkg: { env: { HOME: { why: "w" } } },
      }),
    ).toEqual([]);
  });

  it("finds a use once per file and entry", () => {
    expect(
      rules([env("pkg/a.ts", "HOME"), env("pkg/a.ts", "HOME", 4)], {}),
    ).toEqual(["new-env pkg env HOME"]);
  });

  it("holds a name built at run time to the files and counts listed", () => {
    const policy: Policy = {
      pkg: { env: { "{}": { files: { "a.ts": 1 }, why: "w" } } },
    };
    expect(rules([env("pkg/a.ts", "{}")], policy)).toEqual([]);
    expect(rules([env("pkg/b.ts", "{}")], policy)).toEqual([
      "new-env pkg env {}",
    ]);
    expect(
      rules([env("pkg/a.ts", "{}"), env("pkg/a.ts", "{}", 2)], policy),
    ).toEqual(["new-env pkg env {}"]);
  });

  it("refuses the network to a package without a network why", () => {
    const fetch: PlacedUse = {
      at: 0,
      key: "network",
      line: 1,
      path: "pkg/a.ts",
      text: "",
    };
    expect(rules([fetch], {})).toEqual(["new-network pkg network "]);
    expect(rules([fetch], { pkg: { network: "w" } })).toEqual([]);
  });

  it("holds every eval to its file", () => {
    const run: PlacedUse = {
      at: 0,
      entry: "eval(x)",
      key: "eval",
      line: 1,
      path: "pkg/a.ts",
      text: "",
    };
    expect(
      rules([run], {
        pkg: { eval: { "eval(x)": { files: { "b.ts": 1 }, why: "w" } } },
      }),
    ).toEqual(["new-eval pkg eval eval(x)"]);
  });
});
