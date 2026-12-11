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

  it("flags a grit condition in the engine, which grit runs as Python", () => {
    expect(
      flagged([
        {
          line: '// <if expr="().__class__">',
          path: "platform/core/engine/src/ui/webui/resources/x.ts",
        },
        {
          line: '+  <if expr="is_linux">',
          path: "platform/core/engine/patches/0400-x.patch",
        },
        {
          line: "// <if ",
          path: "platform/core/engine/src/ui/webui/resources/y.ts",
        },
        { line: '<if expr="x">', path: "shells/x/src/a.ts" },
      ]),
    ).toEqual([
      "dynamic-code platform/core/engine/src/ui/webui/resources/x.ts",
      "dynamic-code platform/core/engine/patches/0400-x.patch",
      "dynamic-code platform/core/engine/src/ui/webui/resources/y.ts",
    ]);
  });

  it("refuses an engine assembly file that includes a header or a file's bytes", () => {
    const dir = "platform/core/engine/src/components/domicile";
    expect(
      flagged([
        { line: '#include "asm_macros.S"', path: `${dir}/a.S` },
        { line: '%include "x86inc.asm"', path: `${dir}/b.asm` },
        { line: '#include "payload.h"', path: `${dir}/c.S` },
        { line: "#inc\\", path: `${dir}/d.S` },
        { line: 'lude "payload.h"', path: `${dir}/d.S` },
        { line: '  .incbin "blob.bin"', path: `${dir}/e.s` },
        { line: "#include MACRO", path: `${dir}/f.S` },
        { line: '#import "g.S"', path: `${dir}/g.S` },
        { line: '#embed "blob.bin"', path: `${dir}/h.S` },
        { line: "#define P(x) x##.h", path: `${dir}/i.S` },
        { line: "%define P x %+ .h", path: `${dir}/j.asm` },
        { line: "%strcat P 'x', '.h'", path: `${dir}/k.asm` },
        { line: "  .inc\\arg", path: `${dir}/l.S` },
        { line: '#include "../../../payload.S"', path: `${dir}/m.S` },
        { line: '#include "/tmp/payload.S"', path: `${dir}/n.S` },
        { line: '#include_next "o.S"', path: `${dir}/o.S` },
        { line: '%:import "net/base/net_errors.h"', path: `${dir}/p.S` },
        { line: "%:define P(a, b) a %:%: b", path: `${dir}/q.S` },
        { line: ".macro m", path: `${dir}/r.S` },
        { line: '  .inc\\()lude "r.s"', path: `${dir}/r.S` },
        { line: ".irp d,.incl", path: `${dir}/s.S` },
        { line: "%macro m 2", path: `${dir}/t.asm` },
        { line: '  %1%2 "t.bin"', path: `${dir}/t.asm` },
        { line: "  ret", path: `${dir}/u.S` },
        { line: '#include "payload.h"', path: "tools/x/a.S" },
      ]),
    ).toEqual([
      `assembly-include ${dir}/c.S`,
      `assembly-include ${dir}/d.S`,
      `assembly-include ${dir}/e.s`,
      `assembly-include ${dir}/f.S`,
      `assembly-include ${dir}/g.S`,
      `assembly-include ${dir}/h.S`,
      `assembly-include ${dir}/i.S`,
      `assembly-include ${dir}/j.asm`,
      `assembly-include ${dir}/k.asm`,
      `assembly-include ${dir}/l.S`,
      `assembly-include ${dir}/m.S`,
      `assembly-include ${dir}/n.S`,
      `assembly-include ${dir}/o.S`,
      `assembly-include ${dir}/p.S`,
      `assembly-include ${dir}/q.S`,
      `assembly-include ${dir}/r.S`,
      `assembly-include ${dir}/s.S`,
      `assembly-include ${dir}/t.asm`,
    ]);
  });

  it("flags code that is built at runtime or hidden in encodings", () => {
    expect(
      flagged([
        { line: 'eval "$code"', path: "a.sh" },
        { line: "eval(code)", path: "b.py" },
        { line: "const s = String.fromCharCode(104, 105);", path: "c.ts" },
        { line: "const s = atob(x);", path: "d.ts" },
        { line: 'const host = "\\x65vil";', path: "e.ts" },
        { line: `const blob = "${"QUJD".repeat(60)}";`, path: "f.rs" },
        { line: `const key = "${"ab".repeat(70)}";`, path: "g.nix" },
        { line: "x ".repeat(501), path: "h.mjs" },
      ]),
    ).toEqual([
      "dynamic-code a.sh",
      "dynamic-code b.py",
      "encoded-text c.ts",
      "encoded-text d.ts",
      "encoded-text e.ts",
      "encoded-blob f.rs",
      "encoded-blob g.nix",
      "minified h.mjs",
    ]);
  });

  it("passes ordinary code, escapes in a shell script, and code a policy lists", () => {
    expect(
      flagged([
        { line: "const f = new Function(body);", path: "x.ts" },
        { line: "eval(code)", path: "y.js" },
        { line: "const evaluate = (x: number) => x;", path: "a.ts" },
        { line: "printf '\\x1b[0m'", path: "b.sh" },
        { line: "A page never calls `eval(code)`.", path: "docs/CLI.md" },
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
          line: "eval(x)",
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
        { line: "eval $a", path: "a.sh" },
        { line: "eval $b", path: "a.sh" },
      ]),
    ).toEqual(["dynamic-code a.sh"]);
  });
});
