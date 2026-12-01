import { describe, expect, it } from "bun:test";

import { unreadableCodeFindings } from "./unreadable-code";

const flagged = (
  lines: readonly { path: string; line: string }[],
  binaries: string[] = [],
) =>
  unreadableCodeFindings({ added: lines, binaries }).map(
    (f) => `${f.rule} ${f.path}`,
  );

describe("unreadableCodeFindings", () => {
  it("flags a binary file, but not an image, video or font", () => {
    expect(
      flagged(
        [],
        [
          "tools/payload.bin",
          "docs/media/hero.png",
          "ui/src/fonts/inter.woff2",
        ],
      ),
    ).toEqual(["binary-file tools/payload.bin"]);
  });

  it("flags code that is hidden in encodings", () => {
    expect(
      flagged([
        { line: "const s = String.fromCharCode(104, 105);", path: "c.ts" },
        { line: "const s = atob(x);", path: "d.ts" },
        { line: 'const host = "\\x65vil";', path: "e.ts" },
        { line: `const blob = "${"QUJD".repeat(60)}";`, path: "f.rs" },
        { line: `const key = "${"ab".repeat(70)}";`, path: "g.nix" },
        { line: "x ".repeat(501), path: "h.mjs" },
      ]),
    ).toEqual([
      "encoded-text c.ts",
      "encoded-text d.ts",
      "encoded-text e.ts",
      "encoded-blob f.rs",
      "encoded-blob g.nix",
      "minified h.mjs",
    ]);
  });

  it("passes ordinary code, and escapes in a shell script", () => {
    expect(
      flagged([
        { line: "const evaluate = (x: number) => x;", path: "a.ts" },
        { line: "printf '\\x1b[0m'", path: "b.sh" },
        { line: `FILTER="${"Suite.*:".repeat(200)}"`, path: "unit-tests.sh" },
        {
          line: '  integrity: "sha512-' + "A".repeat(86) + '==",',
          path: "bun.lock",
        },
      ]),
    ).toEqual([]);
  });

  it("passes a generated file, whose check is a sensitive path", () => {
    expect(
      flagged([
        {
          line: "const s = atob(x);",
          path: "platform/core/engine/src/third_party/blink/renderer/modules/domicile/domicile_layer.js",
        },
      ]),
    ).toEqual([]);
  });

  it("flags a file name with a control character in it", () => {
    expect(flagged([{ line: "x", path: "odd\tname.ts" }])).toEqual([
      "unusual-name odd\tname.ts",
    ]);
  });

  it("reports a file once per rule", () => {
    expect(
      flagged([
        { line: "const s = atob(a);", path: "a.ts" },
        { line: "const s = atob(b);", path: "a.ts" },
      ]),
    ).toEqual(["encoded-text a.ts"]);
  });
});
