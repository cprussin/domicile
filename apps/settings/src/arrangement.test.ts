import { describe, expect, it } from "bun:test";

import { arranged, dropped, rejoined, stepped } from "./arrangement";
import type { Placement } from "./config-schema";
import type { Monitor } from "./host";

const placement = (
  display: string,
  rest: Partial<Placement> = {},
): Placement => ({
  adaptive_sync: false,
  display,
  enabled: true,
  hdr: false,
  mode: undefined,
  position: undefined,
  refresh: undefined,
  scale: 1,
  sdr_white: undefined,
  transform: "normal",
  ...rest,
});

const MONITORS: Monitor[] = [
  { hdr: "off", mode: [3840, 2160], names: ["drm-1", "DEL BIG 1"] },
  { hdr: "off", mode: [1920, 1200], names: ["drm-2"] },
];

const A = { height: 1000, width: 2000, x: 0, y: 0 };
const B = { height: 500, width: 1000, x: 2000, y: 0 };
const C = { height: 500, width: 1000, x: 3000, y: 0 };

describe("arranged", () => {
  it("sizes a monitor by its mode, turned and then scaled", () => {
    expect(
      arranged(
        [
          placement("DEL BIG 1", { scale: 1.2, transform: "rotate-270" }),
          placement("drm-2", { mode: [1280, 720] }),
          placement("away"),
        ],
        MONITORS,
      ),
    ).toEqual([
      { height: 3200, width: 1800, x: 0, y: 0 },
      { height: 720, width: 1280, x: 1800, y: 0 },
      { height: 1080, width: 1920, x: 3080, y: 0 },
    ]);
  });

  it("puts one with no position right of those that have one", () => {
    expect(
      arranged(
        [placement("drm-2"), placement("drm-1", { position: [-100, -50] })],
        MONITORS,
      ),
    ).toEqual([
      { height: 1200, width: 1920, x: 3740, y: -50 },
      { height: 2160, width: 3840, x: -100, y: -50 },
    ]);
  });
});

describe("dropped", () => {
  it("lands against the nearest edge, lined up with a near one", () => {
    expect(dropped([A, B], 1, { x: 2300, y: 480 })).toEqual([
      A,
      { ...B, x: 2000, y: 500 },
    ]);
  });

  it("starts the arrangement at 0, 0 again", () => {
    expect(dropped([A, B], 1, { x: -1100, y: 200 })).toEqual([
      { ...A, x: 1000 },
      { ...B, x: 0, y: 250 },
    ]);
  });

  it("keeps some of the edge touching, so the pointer can cross", () => {
    const [, moved] = dropped([A, B], 1, { x: 2000, y: 5000 });
    expect(moved?.y).toBeGreaterThanOrEqual(938);
    expect(moved?.y).toBeLessThanOrEqual(1000);
  });

  it("never lands on another monitor", () => {
    expect(dropped([A, B, C], 2, { x: 2100, y: 0 })).toEqual([
      A,
      B,
      { ...C, x: 2000, y: 500 },
    ]);
  });

  it("puts a monitor of its own at 0, 0", () => {
    expect(dropped([A], 0, { x: 40, y: 90 })).toEqual([A]);
  });
});

describe("rejoined", () => {
  const FOUR_K: Monitor = { hdr: "off", mode: [3840, 2160], names: ["big"] };
  const LEFT: Monitor = { hdr: "off", mode: [1920, 1080], names: ["left"] };
  const RIGHT: Monitor = { hdr: "off", mode: [1920, 1080], names: ["right"] };
  const plugged = [LEFT, FOUR_K, RIGHT];
  const row: [Placement, Placement, Placement] = [
    placement("left", { position: [0, 0] }),
    placement("big", { position: [1920, 0] }),
    placement("right", { position: [5760, 0] }),
  ];
  const [left, big, right] = row;

  it("closes the gap beside a monitor that shrinks", () => {
    expect(
      rejoined(row, [left, { ...big, scale: 2 }, right], 1, plugged),
    ).toEqual([
      [0, 0],
      [1920, 0],
      [3840, 0],
    ]);
  });

  it("makes room for a monitor that grows", () => {
    const before: [Placement, Placement] = [
      { ...big, position: [0, 0], scale: 2 },
      { ...right, position: [1920, 0] },
    ];
    expect(
      rejoined(before, [{ ...before[0], scale: 1 }, before[1]], 0, plugged),
    ).toEqual([
      [0, 0],
      [3840, 0],
    ]);
  });

  it("keeps monitors apart below one that shrinks", () => {
    const before: [Placement, Placement, Placement] = [
      { ...big, position: [0, 0] },
      { ...left, position: [3840, 0] },
      { ...right, position: [3000, 2160] },
    ];
    expect(
      rejoined(
        before,
        [{ ...before[0], scale: 2 }, before[1], before[2]],
        0,
        plugged,
      ),
    ).toEqual([
      [0, 0],
      [1920, 0],
      [3000, 1080],
    ]);
  });

  it("closes the gap a monitor turned off leaves", () => {
    expect(
      rejoined(row, [left, { ...big, enabled: false }, right], 1, plugged),
    ).toEqual([[0, 0], undefined, [1920, 0]]);
  });

  it("puts a monitor turned on beside the others, not over one", () => {
    const after: [Placement, Placement, Placement] = [
      left,
      { ...big, position: [0, 0], scale: 2 },
      { ...right, position: [1920, 0] },
    ];
    expect(
      rejoined(
        [after[0], { ...after[1], enabled: false }, after[2]],
        after,
        1,
        plugged,
      ),
    ).toEqual([
      [0, 0],
      [0, 1080],
      [1920, 0],
    ]);
  });

  it("leaves monitors that still touch", () => {
    expect(
      rejoined(row, [left, big, { ...right, scale: 2 }], 2, plugged),
    ).toBeUndefined();
  });

  it("leaves monitors that were already apart", () => {
    const apart: [Placement, Placement] = [
      left,
      { ...big, position: [4000, 0] },
    ];
    expect(
      rejoined(apart, [left, { ...apart[1], scale: 2 }], 1, plugged),
    ).toBeUndefined();
  });

  it("leaves monitors whose size isn't known", () => {
    expect(
      rejoined(row, [left, { ...big, scale: 2 }, right], 1, [LEFT, FOUR_K]),
    ).toBeUndefined();
  });

  it("leaves monitors the desktop places", () => {
    const placed: [Placement, Placement] = [
      placement("big"),
      placement("right"),
    ];
    expect(
      rejoined(placed, [{ ...placed[0], scale: 2 }, placed[1]], 0, plugged),
    ).toBeUndefined();
  });
});

describe("stepped", () => {
  it("moves a monitor over its neighbor", () => {
    expect(stepped([A, B], 0, "right")).toEqual([
      { ...A, x: 1000 },
      { ...B, x: 0 },
    ]);
  });

  it("moves a monitor above its neighbor, still touching it", () => {
    expect(stepped([A, B], 1, "up")).toEqual([
      { ...A, y: 500 },
      { ...B, x: 1875, y: 0 },
    ]);
  });

  it("leaves one with nothing further that way", () => {
    expect(stepped([A, B], 1, "right")).toEqual([A, B]);
  });
});
