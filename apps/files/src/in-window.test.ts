import { describe, expect, it } from "bun:test";

import { rangeAround, rangeFor, roomOf } from "./in-window";

const LIST = { columns: 1, pitch: 40 };
const GRID = { columns: 4, pitch: 100 };

describe(rangeAround, () => {
  it("holds whole rows around a file, within what there is", () => {
    expect(rangeAround(0, LIST, 1000)).toEqual({ from: 0, to: 31 });
    expect(rangeAround(500, LIST, 1000)).toEqual({ from: 470, to: 531 });
    expect(rangeAround(999, LIST, 1000)).toEqual({ from: 969, to: 1000 });
    expect(rangeAround(501, GRID, 1000)).toEqual({ from: 380, to: 624 });
  });
});

describe(rangeFor, () => {
  const start = rangeAround(0, LIST, 1000);

  it("stays while enough is around what is in sight", () => {
    expect(rangeFor({ bottom: 400, top: 0 }, LIST, 1000, start)).toBe(start);
    expect(rangeFor({ bottom: 799, top: 399 }, LIST, 1000, start)).toBe(start);
  });

  it("moves with what is in sight", () => {
    expect(
      rangeFor({ bottom: 20_400, top: 20_000 }, LIST, 1000, start),
    ).toEqual({ from: 470, to: 541 });
    expect(
      rangeFor({ bottom: 90_000, top: 80_000 }, LIST, 1000, start),
    ).toEqual({ from: 969, to: 1000 });
  });

  it("starts at a whole row when the columns change", () => {
    const { from } = rangeFor({ bottom: 10_400, top: 10_000 }, GRID, 1000, {
      from: 270,
      to: 1000,
    });
    expect(from).toBe(280);
  });
});

describe(roomOf, () => {
  it("is what the rows left out would take", () => {
    expect(roomOf({ from: 8, to: 16 }, GRID, 21)).toEqual({
      above: 200,
      below: 200,
    });
    expect(roomOf({ from: 0, to: 21 }, GRID, 21)).toEqual({
      above: 0,
      below: 0,
    });
  });
});
