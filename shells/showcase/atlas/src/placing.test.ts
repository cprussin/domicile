import { describe, expect, it } from "bun:test";

import { nextThatWay, roomFor, Way } from "./placing";

const SIZE = { height: 400, width: 600 };

describe("roomFor", () => {
  it("puts a window in the middle of an empty view", () => {
    expect(roomFor(SIZE, { x: 3000, y: 2000 }, [])).toEqual({
      ...SIZE,
      x: 2700,
      y: 1800,
    });
  });

  it("puts the next beside it, and a third clear of both", () => {
    const first = { ...SIZE, x: 2700, y: 1800 };
    const second = roomFor(SIZE, { x: 3000, y: 2000 }, [first]);
    expect(second.y).toBe(first.y);
    expect(Math.abs(second.x - first.x)).toBeGreaterThan(SIZE.width);
    const third = roomFor(SIZE, { x: 3000, y: 2000 }, [first, second]);
    expect([first.x, second.x]).not.toContain(third.x);
  });

  it("stays on the sheet", () => {
    const { x, y } = roomFor(SIZE, { x: 0, y: 0 }, []);
    expect(x).toBeGreaterThan(0);
    expect(y).toBeGreaterThan(44);
  });
});

describe("nextThatWay", () => {
  const boxes = new Map([
    ["near", { ...SIZE, x: 1000, y: 0 }],
    ["far", { ...SIZE, x: 2000, y: 0 }],
    ["below", { ...SIZE, x: 1000, y: 800 }],
  ]);

  it("goes to the nearest window straight ahead", () => {
    const from = { x: 300, y: 200 };
    expect(nextThatWay(boxes, from, Way.Right)).toBe("near");
    expect(nextThatWay(boxes, from, Way.Left)).toBeUndefined();
  });

  it("goes down to one below", () => {
    expect(nextThatWay(boxes, { x: 1300, y: 200 }, Way.Down)).toBe("below");
  });
});
