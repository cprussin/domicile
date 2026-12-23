import { describe, expect, it } from "bun:test";

import { lineDiff } from "./line-diff";

const text = (...lines: readonly string[]) => `${lines.join("\n")}\n`;

describe("lineDiff", () => {
  it("counts the lines added and removed", () => {
    expect(
      lineDiff(text("a", "b", "c", "d"), text("a", "x", "y", "c", "d")),
    ).toMatchObject({ added: 2, removed: 1 });
    expect(lineDiff("", text("a", "b"))).toMatchObject({
      added: 2,
      removed: 0,
    });
    expect(lineDiff(text("a", "b"), "")).toMatchObject({
      added: 0,
      removed: 2,
    });
  });

  it("shows each change with three lines around it", () => {
    const before = Array.from({ length: 20 }, (_, index) => `line ${index}`);
    const after = before.map((line) => (line === "line 10" ? "new" : line));
    expect(lineDiff(text(...before), text(...after)).lines).toEqual([
      "@@ -8,7 +8,7 @@",
      " line 7",
      " line 8",
      " line 9",
      "-line 10",
      "+new",
      " line 11",
      " line 12",
      " line 13",
    ]);
  });

  it("joins changes whose surroundings meet, and parts the rest", () => {
    const before = Array.from({ length: 30 }, (_, index) => `line ${index}`);
    const after = before.filter(
      (line) => !["line 5", "line 10", "line 25"].includes(line),
    );
    const { lines } = lineDiff(text(...before), text(...after));
    expect(lines.filter((line) => line.startsWith("@@"))).toEqual([
      "@@ -3,12 +3,10 @@",
      "@@ -23,7 +21,6 @@",
    ]);
  });

  it("answers soon for long files with nothing in common", () => {
    const long = (prefix: string) =>
      text(...Array.from({ length: 50_000 }, (_, index) => prefix + index));
    expect(lineDiff(long("a"), long("b"))).toMatchObject({
      added: 50_000,
      removed: 50_000,
    });
  }, 2000);
});
