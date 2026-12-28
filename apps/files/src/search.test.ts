import { describe, expect, it } from "bun:test";

import { entryOf, Sort } from "./entry";
import { item } from "./fake-files";
import {
  Filter,
  isSearch,
  partsOf,
  queryOf,
  sortedFinds,
  wordsOf,
} from "./search";

describe(isSearch, () => {
  it("takes words or a filter", () => {
    expect(isSearch({ filter: undefined, text: "  " })).toBe(false);
    expect(isSearch({ filter: undefined, text: "a" })).toBe(true);
    expect(isSearch({ filter: Filter.Pictures, text: "" })).toBe(true);
  });
});

describe(queryOf, () => {
  const NOW = 1_000_000_000;

  it("asks for the words alone, or narrowed by a filter", () => {
    expect(queryOf({ filter: undefined, text: "a" }, NOW)).toEqual({
      endings: [],
      text: "a",
    });
    expect(queryOf({ filter: Filter.ThisWeek, text: "" }, NOW)).toEqual({
      changed_since_ms: NOW - 604_800_000,
      endings: [],
      text: "",
    });
    expect(queryOf({ filter: Filter.Large, text: "" }, NOW).larger_than).toBe(
      10_000_000,
    );
  });

  it.each([
    [Filter.Pictures, ["jpg", "heic"]],
    [Filter.Documents, ["pdf", "md", "xlsx"]],
    [Filter.VideoAndAudio, ["mp4", "mp3"]],
  ])("asks for the endings of filter %p", (filter, endings) => {
    expect(queryOf({ filter, text: "" }, NOW).endings).toEqual(
      expect.arrayContaining(endings),
    );
  });
});

describe(sortedFinds, () => {
  it("puts names before what is in files", () => {
    const inside = { ...entryOf("/a", item("a")), line: "b" };
    const named = entryOf("/b", item("b"));
    expect(sortedFinds([inside, named], Sort.Name)).toEqual([named, inside]);
  });
});

describe(partsOf, () => {
  it("parts a text at its words, in any case", () => {
    expect(
      partsOf("Iced COFFEE, a (good) one", wordsOf(" coffee (good)")),
    ).toEqual(["Iced ", "COFFEE", ", a ", "(good)", " one"]);
    expect(partsOf("tea", [])).toEqual(["tea"]);
  });
});
