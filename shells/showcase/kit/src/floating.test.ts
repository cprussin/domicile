import { describe, expect, it } from "bun:test";
import { ResizeEdge } from "@domicile-desktop/sdk/window-state";

import { cascaded, resized, screenOf } from "./floating";

const BOX = { height: 300, width: 200, x: 10, y: 20 };
const NONE = {
  maxHeight: undefined,
  maxWidth: undefined,
  minHeight: undefined,
  minWidth: undefined,
};

describe("resized", () => {
  it("moves the edge that is pulled and keeps the others", () => {
    expect(resized(BOX, ResizeEdge.BottomRight, 5, 7, NONE)).toEqual({
      height: 307,
      width: 205,
      x: 10,
      y: 20,
    });
    expect(resized(BOX, ResizeEdge.TopLeft, 5, 7, NONE)).toEqual({
      height: 293,
      width: 195,
      x: 15,
      y: 27,
    });
  });

  it("stops at the client's limits, with the far edge where it was", () => {
    const limits = { ...NONE, maxWidth: 220, minWidth: 150 };
    expect(resized(BOX, ResizeEdge.Left, 500, 0, limits)).toMatchObject({
      width: 150,
      x: 60,
    });
    expect(resized(BOX, ResizeEdge.Right, 500, 0, limits)).toMatchObject({
      width: 220,
      x: 10,
    });
  });
});

describe("cascaded", () => {
  it("steps down from the corner past the windows already there", () => {
    const area = { height: 900, width: 1400, x: 0, y: 30 };
    const first = cascaded(area, { height: 500, width: 700 }, []);
    const second = cascaded(area, { height: 500, width: 700 }, [first]);
    expect(second.x).toBeGreaterThan(first.x);
    expect(second.y).toBeGreaterThan(first.y);
  });

  it("fits a window too big for the area", () => {
    const area = { height: 400, width: 600, x: 100, y: 30 };
    const box = cascaded(area, { height: 5000, width: 5000 }, []);
    expect(box.x + box.width).toBeLessThanOrEqual(700);
    expect(box.y + box.height).toBeLessThanOrEqual(430);
  });
});

describe("screenOf", () => {
  const screens = [
    { height: 900, name: "A", width: 1000, x: 0, y: 0 },
    { height: 900, name: "B", width: 1000, x: 1000, y: 0 },
  ];

  it("is the one the middle of the box is on", () => {
    const box = { height: 100, width: 400, x: 850, y: 0 };
    expect(screenOf(box, screens)?.name).toBe("B");
  });

  it("is the first for a box on none", () => {
    const box = { height: 100, width: 400, x: 9000, y: 0 };
    expect(screenOf(box, screens)?.name).toBe("A");
    expect(screenOf(undefined, screens)?.name).toBe("A");
    expect(screenOf(box, [])).toBeUndefined();
  });
});
