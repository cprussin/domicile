import { describe, expect, it } from "bun:test";

import {
  clamped,
  filling,
  layOf,
  onMap,
  panned,
  showing,
  shownIn,
  wholeOf,
  zoomed,
} from "./camera";
import { SHEET } from "./sheet";

const VIEW = { height: 840, width: 1440, x: 0, y: 60 };
const CAMERA = { x: 4000, y: 3000, zoom: 1 };

describe("clamped", () => {
  it("stops at the edge of the map and at the whole of it", () => {
    expect(clamped({ x: -10, y: 99_999, zoom: 0.001 }, VIEW)).toEqual({
      x: 0,
      y: SHEET.height,
      zoom: wholeOf(VIEW).zoom,
    });
  });
});

describe("wholeOf", () => {
  it("has the whole map in view", () => {
    const { height, width, x, y } = shownIn(wholeOf(VIEW), VIEW, VIEW);
    expect(x).toBeLessThan(0);
    expect(y).toBeLessThan(0);
    expect(x + width).toBeGreaterThan(SHEET.width);
    expect(y + height).toBeGreaterThan(SHEET.height);
  });
});

describe("onMap", () => {
  it("undoes how the map is laid", () => {
    const camera = { ...CAMERA, zoom: 0.5 };
    const lay = layOf(camera, VIEW);
    const at = onMap(camera, VIEW, { x: 200, y: 300 });
    expect(lay.x + at.x * lay.zoom).toBeCloseTo(200);
    expect(lay.y + at.y * lay.zoom).toBeCloseTo(300);
  });
});

describe("panned", () => {
  it("moves further over the map from further away", () => {
    expect(panned({ ...CAMERA, zoom: 0.5 }, VIEW, 10, -20)).toEqual({
      x: 4020,
      y: 2960,
      zoom: 0.5,
    });
  });
});

describe("zoomed", () => {
  it("keeps what is under the pointer there", () => {
    const pointer = { x: 1200, y: 200 };
    const nearer = zoomed(CAMERA, VIEW, pointer, 0.6);
    const before = onMap(CAMERA, VIEW, pointer);
    const after = onMap(nearer, VIEW, pointer);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });
});

describe("showing", () => {
  it("stays put for a window in view", () => {
    const box = { height: 400, width: 600, x: 3900, y: 2900 };
    expect(showing(CAMERA, VIEW, box)).toEqual(CAMERA);
  });

  it("goes just far enough for one that is not", () => {
    const box = { height: 400, width: 600, x: 4800, y: 2900 };
    const { x, y } = showing(CAMERA, VIEW, box);
    expect(y).toBe(CAMERA.y);
    expect(x + VIEW.width / 2).toBe(box.x + box.width + 40);
  });

  it("shows a window that does not fit from its corner", () => {
    const box = { height: 400, width: 3000, x: 3000, y: 2900 };
    expect(showing(CAMERA, VIEW, box).x - VIEW.width / 2).toBe(box.x - 40);
  });

  it("comes back near from a look at the whole map", () => {
    const box = { height: 400, width: 600, x: 100, y: 100 };
    expect(showing(wholeOf(VIEW), VIEW, box).zoom).toBe(1);
  });
});

describe("filling", () => {
  it("lays a window over a whole screen", () => {
    const screen = { height: 900, width: 1440, x: 1440, y: 0 };
    const box = { ...screen, x: 5000, y: 2000 };
    const lay = layOf(filling(VIEW, screen, box), VIEW);
    expect([lay.x + box.x, lay.y + box.y]).toEqual([screen.x, screen.y]);
  });
});
