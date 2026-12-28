import { describe, expect, it } from "bun:test";

import { NO_UNIT, unitAt } from "./attribution";
import { stretchesOf } from "./stretches";

describe(stretchesOf, () => {
  it("starts a stretch wherever the unit changes, counting from 1", () => {
    // Sources 0, 0, 1 at columns 0, 4, 8, then source 0 at the next line's 2.
    expect(stretchesOf("AAAA,IAAA,ICAA;EDAA", [7, 9])).toEqual([
      1,
      1,
      7,
      1,
      9,
      9,
      2,
      1,
      NO_UNIT,
      2,
      3,
      7,
    ]);
  });

  it("gives a line no mapping is on to no unit", () => {
    expect(stretchesOf("AAAA;;AAAA", [7])).toEqual([
      1,
      1,
      7,
      2,
      1,
      NO_UNIT,
      3,
      1,
      7,
    ]);
  });

  it("joins the sources of one unit", () => {
    expect(stretchesOf("AAAA,ICAA", [7, 7])).toEqual([1, 1, 7]);
  });

  it("gives text of no source to no unit", () => {
    expect(stretchesOf("AAAA,I,IAAA", [7])).toEqual([
      1,
      1,
      7,
      1,
      5,
      NO_UNIT,
      1,
      9,
      7,
    ]);
  });

  it("reads a column past one digit", () => {
    // 1000 is "w+B".
    expect(stretchesOf("w+BAAA", [7])).toEqual([1, 1001, 7]);
  });

  it("fails on a segment that is none", () => {
    expect(() => stretchesOf("A*AA", [7])).toThrow(
      "A*AA is no source map segment",
    );
  });
});

describe(unitAt, () => {
  const stretches = [2, 5, 0, 2, 9, 1, 4, 1, 2];

  it("finds the stretch a place is in", () => {
    expect(
      [
        [2, 5],
        [2, 8],
        [2, 9],
        [3, 1],
        [4, 1],
        [9, 9],
      ].map(([line = 0, column = 0]) => unitAt(stretches, line, column)),
    ).toEqual([0, 0, 1, 1, 2, 2]);
  });

  it("is no unit's before the first", () => {
    expect(unitAt(stretches, 2, 4)).toBe(NO_UNIT);
    expect(unitAt([], 1, 1)).toBe(NO_UNIT);
  });
});
