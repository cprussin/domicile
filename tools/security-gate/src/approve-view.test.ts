import { describe, expect, it } from "bun:test";

import { describeChange } from "./approve-view";

// biome-ignore lint/suspicious/noControlCharactersInRegex: strips the view's colors
const plain = (text: string): string => text.replace(/\u001b\[[0-9;]*m/gu, "");

describe("describeChange", () => {
  it("shows a changed entry's files as only what changed", () => {
    expect(
      plain(
        describeChange({
          check: "Read each use.",
          files: [
            { file: "b.ts", is: 3, was: 2 },
            { file: "c.ts", was: 1 },
            { file: "d.ts", is: 2 },
          ],
          key: "network",
          op: "changed",
          title: "May use the network: which files, and how often, changed",
          unchangedFiles: 2,
          was: "a.ts (1), b.ts (2), c.ts (1), e.ts (1)",
          why: "a.ts (1), b.ts (3), d.ts (2), e.ts (1)",
        }),
      ),
    ).toBe(
      [
        "  ~ May use the network: which files, and how often, changed",
        "      ~ b.ts: 2 → 3",
        "      − c.ts (was 1)",
        "      + d.ts (2)",
        "      2 other files unchanged",
        "      Check: Read each use.",
        "",
      ].join("\n"),
    );
  });
});
