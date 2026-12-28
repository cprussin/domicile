import { describe, expect, it } from "bun:test";
import { pickedPages, sheetsOfPaper } from "./sheets";

const size = { height: 1650, width: 1275 };

describe("pickedPages", () => {
  it("is every page without ranges", () => {
    expect(pickedPages([size, size], [])).toStrictEqual([
      { number: 1, size },
      { number: 2, size },
    ]);
  });

  it("is each page a range names, once and in order", () => {
    expect(
      pickedPages(
        [size, size, size, size],
        [
          { first: 4, last: 9 },
          { first: 1, last: 2 },
          { first: 2, last: 2 },
        ],
      ).map(({ number }) => number),
    ).toStrictEqual([1, 2, 4]);
  });
});

describe("sheetsOfPaper", () => {
  it("puts two pages on a sheet, and starts each copy on a new one", () => {
    expect(sheetsOfPaper(3, false, 2)).toBe(6);
    expect(sheetsOfPaper(3, true, 2)).toBe(4);
  });
});
