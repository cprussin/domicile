import { describe, expect, it } from "bun:test";

import { SHEET, SQUARE } from "./sheet";
import { heightAt, terrainOf } from "./terrain";

describe("terrainOf", () => {
  it("has land, woods and water on the sheet", () => {
    const land = terrainOf({ ...SHEET, x: 0, y: 0 }, 100);
    for (const path of Object.values(land)) {
      expect(path).toStartWith("M");
    }
  });

  it("meets the next square's land at their edge", () => {
    const one = terrainOf({ ...SQUARE, x: 0, y: 0 }, 20).shore;
    const next = terrainOf({ ...SQUARE, x: SQUARE.width, y: 0 }, 20).shore;
    const onEdge = (path: string) =>
      new Set(path.match(/(?<=M|(?:^|[ M])[\d.]+ [\d.]+ )1600 [\d.]+/g));
    expect(onEdge(one).size).toBeGreaterThan(0);
    expect(onEdge(one)).toEqual(onEdge(next));
  });

  it("is the same land every time", () => {
    expect(heightAt(1234, 567)).toBe(heightAt(1234, 567));
  });
});
