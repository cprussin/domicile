import { describe, expect, it } from "bun:test";

import { FIRST_PAGE, onScreen, pageAt } from "./on-screen";

/** The places drawn of a list of `count`, as its first, last and how many. */
const drawn = (
  count: number,
  page: { at: number; holds: number },
  highlighted?: number,
): readonly (number | undefined)[] => {
  const places = onScreen(
    Array.from({ length: count }, (_, at) => at),
    page,
    highlighted,
  ).map(({ at, row }) => {
    expect(row).toBe(at);
    return at;
  });
  return [places[0], places.at(-1), places.length];
};

describe("pageAt", () => {
  const measured = { count: 1000, height: 40_000, scrolled: 0, visible: 390 };

  it("holds the rows that show, a cut one included", () => {
    expect(pageAt(measured)).toStrictEqual({ at: 0, holds: 10 });
  });

  it("counts the pages above", () => {
    expect(pageAt({ ...measured, scrolled: 799 }).at).toBe(1);
    expect(pageAt({ ...measured, scrolled: 800 }).at).toBe(2);
  });

  // The column names are above the list, in the same scroller.
  it("is on the first page before the list's own top", () => {
    expect(pageAt({ ...measured, scrolled: -30 }).at).toBe(0);
  });

  it("is the first page of a list that is empty or not laid out", () => {
    expect(pageAt({ ...measured, count: 0, height: 0 })).toBe(FIRST_PAGE);
    expect(pageAt({ ...measured, visible: 0 })).toBe(FIRST_PAGE);
  });
});

describe("onScreen", () => {
  it("draws a short list whole", () => {
    expect(drawn(12, { at: 0, holds: 10 })).toStrictEqual([0, 11, 12]);
  });

  it("draws a page before the visible one and two after", () => {
    expect(drawn(1000, { at: 5, holds: 10 })).toStrictEqual([40, 79, 40]);
  });

  it("draws the end of a list shorter than where it was scrolled to", () => {
    expect(drawn(100, { at: 50, holds: 10 })).toStrictEqual([60, 99, 40]);
  });

  it("draws the highlighted row wherever it is", () => {
    expect(drawn(1000, { at: 5, holds: 10 }, 2)).toStrictEqual([2, 79, 41]);
    expect(drawn(1000, { at: 5, holds: 10 }, 50)).toStrictEqual([40, 79, 40]);
    expect(drawn(1000, { at: 5, holds: 10 }, 999)).toStrictEqual([40, 999, 41]);
  });

  it("draws nothing of an empty list", () => {
    expect(drawn(0, { at: 3, holds: 10 })).toStrictEqual([
      undefined,
      undefined,
      0,
    ]);
  });
});
