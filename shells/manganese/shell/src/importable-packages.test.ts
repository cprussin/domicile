import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import manifest from "../package.json";

const DOCS = ["docs/TOP-BAR.md", "../../../docs/SHELL-SYSTEM-ACCESS.md"].map(
  (page) => join(import.meta.dir, "..", page),
);

/** Every Domicile package a table in the docs offers to shells and configs. */
const offered = DOCS.flatMap((page) =>
  [
    ...readFileSync(page, "utf8").matchAll(
      /^\|.*`(@domicile-desktop\/[^/`]+)[^`]*` \|/gm,
    ),
  ].map(([, name = ""]) => name),
);

describe("the packages the docs offer to shells and configs", () => {
  it("include the bar's items and the system libraries", () => {
    expect(offered).toContain("@domicile-desktop/manganese-bar-module-mode");
    expect(offered).toContain("@domicile-desktop/system-battery");
  });

  // An install has only what manganese depends on, and a shell's imports of
  // Domicile's packages resolve as manganese's do.
  it.each([...new Set(offered)])("%s is a dependency of manganese", (name) => {
    expect(Object.keys(manifest.dependencies)).toContain(name);
  });
});
