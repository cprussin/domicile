import { describe, expect, it } from "bun:test";

import { dragFrom } from "./drag";

const pointer = (type: string, x: number, y: number, pointerId = 1) => {
  document.documentElement.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      clientX: x,
      clientY: y,
      pointerId,
    }),
  );
};

const drag = () => {
  const moves: (readonly [number, number])[] = [];
  let ends = 0;
  dragFrom(
    { pointerId: 1, x: 100, y: 50 },
    {
      onEnd: () => {
        ends += 1;
      },
      onMove: (dx, dy) => {
        moves.push([dx, dy]);
      },
    },
  );
  return { ends: () => ends, moves };
};

describe("dragFrom", () => {
  it("measures from the press, so steps do not drift", () => {
    const { ends, moves } = drag();
    pointer("pointermove", 110, 50);
    pointer("pointermove", 105, 70);
    pointer("pointerup", 105, 70);
    pointer("pointermove", 0, 0);
    expect(moves).toEqual([
      [10, 0],
      [5, 20],
    ]);
    expect(ends()).toBe(1);
  });

  it("leaves another finger be, and ends when the press is lost", () => {
    const { ends, moves } = drag();
    pointer("pointermove", 1, 1, 2);
    pointer("pointerup", 1, 1, 2);
    expect(moves).toEqual([]);
    expect(ends()).toBe(0);
    pointer("pointercancel", 1, 1);
    expect(ends()).toBe(1);
  });
});
