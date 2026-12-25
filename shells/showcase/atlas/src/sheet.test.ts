import { describe, expect, it } from "bun:test";

import { SQUARE, squareAt, squareNamed, squaresOver } from "./sheet";

describe("squareAt", () => {
  it("names the square a point is in", () => {
    expect(squareAt({ x: 0, y: 0 })).toBe("A1");
    expect(squareAt({ x: 2 * SQUARE.width + 5, y: 3 * SQUARE.height })).toBe(
      "C4",
    );
  });

  it("names the nearest square to a point off the sheet", () => {
    expect(squareAt({ x: -40, y: 99_999 })).toBe("A6");
  });
});

describe("squareNamed", () => {
  it("finds a square however it is typed", () => {
    expect(squareNamed(" c4 ")).toEqual({
      ...SQUARE,
      x: 2 * SQUARE.width,
      y: 3 * SQUARE.height,
    });
  });

  it.each(["", "c", "c9", "j2", "c44", "cat"])("finds none for %p", (name) => {
    expect(squareNamed(name)).toBeUndefined();
  });
});

describe("squaresOver", () => {
  it("names every square a box touches", () => {
    expect(squaresOver({ height: 100, width: 200, x: 1500, y: 950 })).toEqual([
      "A1",
      "A2",
      "B1",
      "B2",
    ]);
  });
});
