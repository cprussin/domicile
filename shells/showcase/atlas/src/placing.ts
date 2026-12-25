// Where a new window goes on the map, and which window is next that way.

import type { Box } from "@domicile-desktop/sdk/desktop/windows";

import { SIGN } from "./camera";
import type { Point } from "./sheet";
import { centerOf, SHEET } from "./sheet";

/** Between one window and the next. */
const GAP = 36;

/** A step up or down counts for more, as a screen is wider than it is tall. */
const UPRIGHT = 1.6;

/** How finely places are tried. */
const STEP = 40;

/** The free place for `size` with its middle nearest to `around`. */
export const roomFor = (
  size: Pick<Box, "height" | "width">,
  around: Point,
  taken: readonly Box[],
): Box => {
  const corner = within(size, {
    x: around.x - size.width / 2,
    y: around.y - size.height / 2,
  });
  const free = [
    corner,
    // Against each window's sides, and about it on a grid.
    ...taken.flatMap((box) => beside(box, size, corner)),
    ...GRID.map(({ x, y }) => ({ x: corner.x + x, y: corner.y + y })),
  ]
    .map((point) => ({ ...size, ...within(size, point) }))
    .filter((box) => taken.every((other) => !crowds(box, other)));
  const away = (box: Box) =>
    Math.hypot(box.x - corner.x, UPRIGHT * (box.y - corner.y));
  return (
    free.reduce<Box | undefined>(
      (best, box) =>
        best === undefined || away(box) < away(best) ? box : best,
      undefined,
    ) ?? { ...size, ...corner }
  );
};

const REACH = 60;

const GRID: readonly Point[] = Array.from({ length: 2 * REACH + 1 }, (_, i) =>
  Array.from({ length: 2 * REACH + 1 }, (__, j) => ({
    x: (i - REACH) * STEP,
    y: (j - REACH) * STEP,
  })),
).flat();

const beside = (
  box: Box,
  size: Pick<Box, "height" | "width">,
  corner: Point,
): readonly Point[] => {
  const right = box.x + box.width + GAP;
  const left = box.x - size.width - GAP;
  const below = box.y + box.height + GAP + SIGN;
  const above = box.y - size.height - GAP - SIGN;
  return [
    { x: right, y: box.y },
    { x: left, y: box.y },
    { x: box.x, y: below },
    { x: box.x, y: above },
    { x: right, y: corner.y },
    { x: left, y: corner.y },
    { x: corner.x, y: below },
    { x: corner.x, y: above },
  ];
};

const within = (
  size: Pick<Box, "height" | "width">,
  { x, y }: Point,
): Point => ({
  x: Math.round(Math.max(GAP, Math.min(SHEET.width - size.width - GAP, x))),
  y: Math.round(
    Math.max(GAP + SIGN, Math.min(SHEET.height - size.height - GAP, y)),
  ),
});

const crowds = (one: Box, two: Box): boolean =>
  one.x < two.x + two.width + GAP &&
  two.x < one.x + one.width + GAP &&
  one.y - SIGN < two.y + two.height + GAP &&
  two.y - SIGN < one.y + one.height + GAP;

export enum Way {
  Left,
  Down,
  Up,
  Right,
}

/** The nearest of `boxes` that way from `from`, or `undefined` for none. */
export const nextThatWay = (
  boxes: ReadonlyMap<string, Box>,
  from: Point,
  way: Way,
): string | undefined => {
  const [next] = [...boxes]
    .flatMap(([id, box]) => {
      const { x, y } = centerOf(box);
      const { across, ahead } = headed(x - from.x, y - from.y, way);
      // Within a quarter turn of straight ahead.
      return ahead > 0 && Math.abs(across) <= ahead * 2
        ? [{ far: ahead + 2 * Math.abs(across), id }]
        : [];
    })
    .toSorted((a, b) => a.far - b.far);
  return next?.id;
};

const headed = (dx: number, dy: number, way: Way) => {
  switch (way) {
    case Way.Left: {
      return { across: dy, ahead: -dx };
    }
    case Way.Right: {
      return { across: dy, ahead: dx };
    }
    case Way.Up: {
      return { across: dx, ahead: -dy };
    }
    case Way.Down: {
      return { across: dx, ahead: dy };
    }
  }
};
