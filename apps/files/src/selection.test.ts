import { describe, expect, it } from "bun:test";

import {
  extendedTo,
  NONE_PICKED,
  pickedAll,
  pickedOnly,
  toggled,
  within,
} from "./selection";

const ORDER = ["a", "b", "c", "d"];

describe(extendedTo, () => {
  it("picks from the item picked last to another, either way", () => {
    expect([...extendedTo(pickedOnly("b"), ORDER, "d").paths]).toEqual([
      "b",
      "c",
      "d",
    ]);
    const back = extendedTo(
      extendedTo(pickedOnly("b"), ORDER, "d"),
      ORDER,
      "a",
    );
    expect([...back.paths]).toEqual(["a", "b"]);
    expect(back.at).toBe("a");
  });

  it("picks one alone when none was picked", () => {
    expect(extendedTo(NONE_PICKED, ORDER, "c")).toEqual(pickedOnly("c"));
  });
});

describe(toggled, () => {
  it("adds an item, then takes it off", () => {
    const both = toggled(pickedOnly("a"), "c");
    expect([...both.paths]).toEqual(["a", "c"]);
    expect([...toggled(both, "a").paths]).toEqual(["c"]);
  });
});

describe(within, () => {
  it("drops items that are gone", () => {
    const all = pickedAll(["a", "gone"]);
    expect(within(all, ORDER)).toEqual(pickedAll(["a"]));
    const kept = pickedAll(["a", "b"]);
    expect(within(kept, ORDER)).toBe(kept);
  });
});
