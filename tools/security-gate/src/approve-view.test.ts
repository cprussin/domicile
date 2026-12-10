import { describe, expect, it } from "bun:test";

import { describeChange, wordDiff } from "./approve-view";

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

  it("marks only the words a new why changed", () => {
    const diff = wordDiff(
      "Fetches the feed daily.",
      "Fetches the news feed hourly.",
    );
    const marked = (words: readonly { text: string; changed: boolean }[]) =>
      words.filter(({ changed }) => changed).map(({ text }) => text);
    expect(marked(diff.was)).toEqual(["daily."]);
    expect(marked(diff.is)).toEqual(["news", "hourly."]);
  });

  it("shows a new why's words through `shown`", () => {
    const diff = wordDiff("a", "a \u001b[31mb");
    expect(diff.is.map(({ text }) => text)).toEqual(["a", "^[[31mb"]);
  });

  it("shows an unchanged why plainly, in quotes", () => {
    expect(
      plain(
        describeChange({
          key: "env",
          op: "changed",
          title: "t",
          was: "one two",
          why: "one three",
        }),
      ),
    ).toBe(
      ["  ~ t", '      Was: "one two"', '      Now: "one three"', ""].join(
        "\n",
      ),
    );
  });

  it("keeps a file name with a newline on its own line", () => {
    const view = plain(
      describeChange({
        files: [{ file: "x.ts\n      − a.ts (was 1)", is: 9 }],
        key: "network",
        op: "changed",
        title: "t",
      }),
    );
    expect(view).toBe(
      ["  ~ t", "      + x.ts^J      − a.ts (was 1) (9)", ""].join("\n"),
    );
  });

  it("marks a word that only looks the same once shown", () => {
    const diff = wordDiff("Reads ^[ here", "Reads \u001b here");
    expect(
      diff.is.filter(({ changed }) => changed).map(({ text }) => text),
    ).toEqual(["^["]);
  });

  it("says when only the spacing of a why changed", () => {
    expect(
      plain(
        describeChange({
          key: "env",
          op: "changed",
          title: "t",
          was: "a b",
          why: "a  b",
        }),
      ),
    ).toContain("(only the spacing changed)");
  });

  it("marks a CR or U+FEFF put between words, shown as it is", () => {
    for (const [between, looks] of [
      ["\r", "^M"],
      ["\ufeff", "<U+FEFF>"],
    ] as const) {
      const view = plain(
        describeChange({
          key: "env",
          op: "changed",
          title: "t",
          was: "a b",
          why: `a${between}b`,
        }),
      );
      expect(view).toContain(`a${looks}b`);
      expect(view).not.toContain("(only the spacing changed)");
    }
  });
});
