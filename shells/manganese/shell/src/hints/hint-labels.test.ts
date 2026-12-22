import { describe, expect, it } from "bun:test";

import { labelsFor } from "./hint-labels";

/** A layout's letters on the home row and the one over it. */
const layoutOf = (home: string, top = ""): ReadonlyMap<string, string> =>
  new Map([
    ...HOME_CODES.map((code, at) => [code, home[at] ?? ""] as const),
    ...TOP_CODES.map((code, at) => [code, top[at] ?? ""] as const),
  ]);

const HOME_CODES = [
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyF",
  "KeyG",
  "KeyH",
  "KeyJ",
  "KeyK",
  "KeyL",
  "Semicolon",
];
const TOP_CODES = [
  "KeyQ",
  "KeyW",
  "KeyE",
  "KeyR",
  "KeyT",
  "KeyY",
  "KeyU",
  "KeyI",
  "KeyO",
  "KeyP",
];

const QWERTY = layoutOf("asdfghjkl;", "qwertyuiop");

describe("labelsFor", () => {
  it("is the home row's letters, whatever the layout puts there", () => {
    expect(labelsFor(3, QWERTY)).toEqual(["a", "s", "d"]);
    expect(labelsFor(10, layoutOf("aoeuidhtns"))).toEqual([..."aoeuidhtns"]);
    expect(labelsFor(3, layoutOf("фывапролдж"))).toEqual(["ф", "ы", "в"]);
  });

  it("needs a letter even for one", () => {
    expect(labelsFor(1, QWERTY)).toEqual(["a"]);
    expect(labelsFor(0, QWERTY)).toEqual([]);
  });

  it("starts no label with another, so the last letter of one is known", () => {
    for (const count of [9, 10, 30, 81, 82, 250, 1000]) {
      const labels = labelsFor(count, QWERTY);
      expect(new Set(labels)).toHaveLength(count);
      expect(
        labels.filter((label) =>
          labels.some((other) => other !== label && other.startsWith(label)),
        ),
      ).toEqual([]);
    }
  });

  it("keeps to two letters while the home row's reach", () => {
    expect(labelsFor(81, QWERTY).every(({ length }) => length <= 2)).toBe(true);
    expect(labelsFor(81, QWERTY).join("")).toMatch(/^[asdfghjkl]+$/u);
  });

  it("takes in the row above rather than a third letter", () => {
    expect(labelsFor(82, QWERTY).every(({ length }) => length <= 2)).toBe(true);
    expect(labelsFor(82, QWERTY).join("")).toMatch(/^[asdfghjklqwertyuiop]+$/u);
  });

  it("falls back to a US keyboard's when the layout types no letters", () => {
    expect(labelsFor(2, new Map())).toEqual(["a", "s"]);
  });
});
