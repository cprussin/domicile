import { describe, expect, it } from "bun:test";

import { endpointsIn, policyMap } from "./policy";

describe("policyMap", () => {
  it("puts each package's uses and endpoints together, leaving out what is empty", () => {
    const policy = policyMap(
      [
        { line: 'await fetch("https://a.org/x");', path: "pkg/a.ts" },
        { line: 'const A = "https://b.org";', path: "other/a.ts" },
      ],
      ["pkg", "other", "gone"],
      {
        gone: { programs: { git: { why: "It ran git." } } },
        pkg: {
          endpoints: { "https://a.org/x": { kind: "fetched", why: "w" } },
          network: "It reads a.org.",
        },
      },
    );
    expect(policy).toEqual({
      other: { endpoints: { "https://b.org": { kind: "", why: "" } } },
      pkg: {
        endpoints: { "https://a.org/x": { kind: "fetched", why: "w" } },
        network: "It reads a.org.",
      },
    });
    expect(Object.keys(endpointsIn(policy))).toEqual(["other", "pkg"]);
  });

  it("gives a use new to a package an empty why", () => {
    expect(
      policyMap([{ line: 'Bun.spawn(["git"]);', path: "pkg/a.ts" }], ["pkg"]),
    ).toEqual({ pkg: { programs: { git: { why: "" } } } });
  });
});
