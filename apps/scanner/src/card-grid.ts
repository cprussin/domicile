// Where the colors of an IT8 card are, in the units `domicile-scanner` finds
// them by: twenty-fourths of its frame's width, from the frame's first corner.

import type { Point } from "./boxes";

/** The card's frame, its gray strip included. */
export const CARD = { height: 16, width: 24 };

/** Where the first color starts, across and down. */
const FIRST = 1.04;

/** Where the strip of grays starts. */
const STRIP = 14;

const ROWS = 12;
const COLUMNS = 22;

export type Patch = {
  /** From 0, or `undefined` for the grays. */
  row: number | undefined;
  column: number;
};

/** Every color, by rows, then the grays. */
export const PATCHES: readonly Patch[] = [
  ...Array.from({ length: ROWS * COLUMNS }, (_, at) => ({
    column: at % COLUMNS,
    row: Math.floor(at / COLUMNS),
  })),
  ...Array.from({ length: CARD.width }, (_, column) => ({
    column,
    row: undefined,
  })),
];

export const patchBox = ({ column, row }: Patch) =>
  row === undefined
    ? { height: CARD.height - STRIP, width: 1, x: column, y: STRIP }
    : { height: 1, width: 1, x: FIRST + column, y: FIRST + row };

/** The card's corners, clockwise from the one by its first color. */
export type Corners = readonly [Point, Point, Point, Point];

/** The point of the card that is at `point` when its corners are straight. */
export const onCard = ([a, b, c, d]: Corners, point: Point): Point => {
  const across = point.x / CARD.width;
  const down = point.y / CARD.height;
  const mixed = (axis: "x" | "y") =>
    (a[axis] * (1 - across) + b[axis] * across) * (1 - down) +
    (d[axis] * (1 - across) + c[axis] * across) * down;
  return { x: mixed("x"), y: mixed("y") };
};

/** How much of each color, from its middle out, is measured. */
const MEASURED = 0.5;

/** The corners of the part of a color that is measured. */
export const measuredPart = (corners: Corners, patch: Patch): Point[] => {
  const { height, width, x, y } = patchBox(patch);
  const edge = (1 - MEASURED) / 2;
  return [
    { x: x + width * edge, y: y + height * edge },
    { x: x + width * (1 - edge), y: y + height * edge },
    { x: x + width * (1 - edge), y: y + height * (1 - edge) },
    { x: x + width * edge, y: y + height * (1 - edge) },
  ].map((point) => onCard(corners, point));
};
