import { describe, expect, it } from "bun:test";

import { hintLabels, HintMatch, hintMatch } from "./hint-labels";

describe("hintLabels", () => {
  it("labels nothing for no targets", () => {
    expect(hintLabels(0)).toEqual([]);
  });

  // Vimium 2.4.2 labels 15 links so: one more than the alphabet, so `s`
  // becomes `ss` and `sa`, and the sort spreads them apart.
  it("lengthens only the labels the count needs, as Vimium does", () => {
    expect(hintLabels(15)).toEqual([
      "a",
      "sa",
      "c",
      "d",
      "e",
      "f",
      "g",
      "h",
      "j",
      "k",
      "l",
      "m",
      "p",
      "ss",
      "w",
    ]);
  });

  // 196 targets fill every two-character label; one more lengthens one.
  it("gives three characters only to targets two cannot cover", () => {
    const lengths = hintLabels(197).map((label) => label.length);
    expect(lengths.filter((length) => length === 2)).toHaveLength(195);
    expect(lengths.filter((length) => length === 3)).toHaveLength(2);
  });

  // Typing one label must never complete another on the way.
  it("never gives a label another label starts with", () => {
    const labels = hintLabels(500);
    expect(new Set(labels).size).toBe(500);
    expect(
      labels.filter((label) =>
        labels.some((other) => other !== label && other.startsWith(label)),
      ),
    ).toEqual([]);
  });
});

describe("hintMatch", () => {
  const labels = ["a", "sa", "ss"];

  it("narrows to the labels the typed keys start", () => {
    expect(hintMatch(labels, "s")).toEqual(HintMatch.Narrowed([1, 2]));
  });

  it("chooses the one label the typed keys start", () => {
    expect(hintMatch(labels, "sa")).toEqual(HintMatch.Chosen(1));
  });

  it("misses when no label starts with the typed keys", () => {
    expect(hintMatch(labels, "x")).toEqual(HintMatch.Missed());
  });
});
