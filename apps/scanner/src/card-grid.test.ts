import { describe, expect, it } from "bun:test";

import type { Corners } from "./card-grid";
import { CARD, measuredPart, onCard, PATCHES } from "./card-grid";

const STRAIGHT: Corners = [
  { x: 0, y: 0 },
  { x: 48, y: 0 },
  { x: 48, y: 32 },
  { x: 0, y: 32 },
];

describe(onCard, () => {
  it("puts the frame's corners on the corners given", () => {
    const corners: Corners = [
      { x: 9, y: 1 },
      { x: 8, y: 7 },
      { x: 2, y: 6 },
      { x: 3, y: 0 },
    ];
    expect(onCard(corners, { x: 0, y: 0 })).toEqual({ x: 9, y: 1 });
    expect(onCard(corners, { x: CARD.width, y: CARD.height })).toEqual({
      x: 2,
      y: 6,
    });
    expect(onCard(corners, { x: 0, y: CARD.height })).toEqual({ x: 3, y: 0 });
  });
});

describe(measuredPart, () => {
  it("is the middle of a color", () => {
    const part = measuredPart(STRAIGHT, { column: 2, row: undefined });
    expect(part).toEqual([
      { x: 4.5, y: 29 },
      { x: 5.5, y: 29 },
      { x: 5.5, y: 31 },
      { x: 4.5, y: 31 },
    ]);
  });

  it("covers all 288 colors", () => {
    expect(PATCHES).toHaveLength(288);
  });
});
