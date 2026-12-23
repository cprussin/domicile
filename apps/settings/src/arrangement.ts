// Where a display profile's monitors sit on the desktop, and where one lands
// when it is dragged or moved with the keyboard.

import type { DisplayTransform, Placement } from "./config-schema";
import type { Monitor } from "./host";

/** A rectangle on the desktop, in logical pixels. */
export type Box = { height: number; width: number; x: number; y: number };

export type Direction = "down" | "left" | "right" | "up";

/** The mode a monitor that isn't plugged in is drawn at. */
const ASSUMED_MODE = [1920, 1080] as const;

/** The share of a monitor's edge that touches its neighbor, at least. */
const LEAST_TOUCHING = 1 / 8;

/** How near edges or middles come before they line up, by the shorter one. */
const LINES_UP_WITHIN = 1 / 10;

/**
 * Each of `placements`' boxes. One with no position goes right of those that
 * have one, in order and level with their top, as the desktop places it.
 */
export const arranged = (
  placements: readonly Placement[],
  monitors: readonly Monitor[],
): Box[] => {
  const sizes = placements.map((placement) => sizeOf(placement, monitors));
  const placed = placements.flatMap(({ position }, at) => {
    const size = sizes[at];
    return position === undefined || size === undefined
      ? []
      : [{ ...size, x: position[0], y: position[1] }];
  });
  let next = Math.max(
    ...placed.map(right),
    placed.length === 0 ? 0 : Number.NEGATIVE_INFINITY,
  );
  const top = placed.length === 0 ? 0 : Math.min(...placed.map(({ y }) => y));
  return placements.map(({ position }, at) => {
    const size = sizes[at] ?? { height: 0, width: 0 };
    if (position === undefined) {
      const box = { ...size, x: next, y: top };
      next = right(box);
      return box;
    } else {
      return { ...size, x: position[0], y: position[1] };
    }
  });
};

/**
 * `boxes` with the one at `index` dropped at `x`, `y`: against the nearest
 * free edge of another, lined up with it if it is near to, and the whole
 * arrangement starting at 0, 0.
 */
export const dropped = (
  boxes: readonly Box[],
  index: number,
  { x, y }: { x: number; y: number },
): Box[] => {
  const moved = boxes[index];
  if (moved === undefined) {
    return [...boxes];
  } else {
    const at = { ...moved, x, y };
    const others = boxes.toSpliced(index, 1);
    const [nearest] = [
      ...spotsBeside(at, others),
      ...spotsAboveAndBelow(at, others),
    ].toSorted((a, b) => distance(a, at) - distance(b, at));
    return fromOrigin(boxes.with(index, nearest ?? at));
  }
};

/**
 * `boxes` with the one at `index` moved one monitor over, or as they are if
 * nothing is further that way.
 */
export const stepped = (
  boxes: readonly Box[],
  index: number,
  direction: Direction,
): Box[] => {
  const moved = boxes[index];
  if (moved === undefined) {
    return [...boxes];
  } else {
    const spots =
      direction === "left" || direction === "right"
        ? spotsBeside
        : spotsAboveAndBelow;
    const [nearest] = spots(moved, boxes.toSpliced(index, 1))
      .filter((spot) => gain(spot, moved, direction) > 0)
      .toSorted((a, b) => distance(a, moved) - distance(b, moved));
    return nearest === undefined
      ? [...boxes]
      : fromOrigin(boxes.with(index, nearest));
  }
};

/** How far `to` is from `from` toward `direction`. */
const gain = (to: Box, from: Box, direction: Direction): number => {
  switch (direction) {
    case "down":
      return to.y - from.y;
    case "left":
      return from.x - to.x;
    case "right":
      return to.x - from.x;
    case "up":
      return from.y - to.y;
  }
};

/** A monitor's logical size, as the desktop works it out. */
const sizeOf = (
  { display, mode, scale, transform }: Placement,
  monitors: readonly Monitor[],
): Pick<Box, "height" | "width"> => {
  const [across, down] =
    mode ??
    monitors.find(({ names }) => names.includes(display))?.mode ??
    ASSUMED_MODE;
  const [width, height] = isTurned(transform) ? [down, across] : [across, down];
  return {
    height: Math.max(1, Math.round((height ?? 0) / scale)),
    width: Math.max(1, Math.round((width ?? 0) / scale)),
  };
};

const isTurned = (transform: DisplayTransform): boolean =>
  transform.endsWith("90") || transform.endsWith("270");

/** The free places left and right of `others`, as near `box` as each has. */
const spotsBeside = (box: Box, others: readonly Box[]): Box[] =>
  free(others, (other) => {
    const y = along(box.y, box.height, other.y, other.height);
    return [
      { ...box, x: right(other), y },
      { ...box, x: other.x - box.width, y },
    ];
  });

/** The free places above and below `others`, as near `box` as each has. */
const spotsAboveAndBelow = (box: Box, others: readonly Box[]): Box[] =>
  free(others, (other) => {
    const x = along(box.x, box.width, other.x, other.width);
    return [
      { ...box, x, y: bottom(other) },
      { ...box, x, y: other.y - box.height },
    ];
  });

/** The boxes `beside` gives for each of `others` that cover none of them. */
const free = (others: readonly Box[], beside: (other: Box) => Box[]): Box[] =>
  others
    .flatMap(beside)
    .filter((spot) => !others.some((other) => overlaps(spot, other)));

/**
 * Where a box of `length` at `start` sits along an edge from `edge` that is
 * `edgeLength` long: touching it, and lined up with its start, end or middle
 * if near it.
 */
const along = (
  start: number,
  length: number,
  edge: number,
  edgeLength: number,
): number => {
  const near = Math.min(length, edgeLength) * LINES_UP_WITHIN;
  const touching = Math.min(length, edgeLength) * LEAST_TOUCHING;
  const kept = Math.min(
    Math.max(start, edge - length + touching),
    edge + edgeLength - touching,
  );
  const line = [
    edge,
    edge + edgeLength - length,
    edge + (edgeLength - length) / 2,
  ].find((at) => Math.abs(at - kept) <= near);
  return Math.round(line ?? kept);
};

const right = ({ width, x }: Box): number => x + width;

const bottom = ({ height, y }: Box): number => y + height;

const overlaps = (a: Box, b: Box): boolean =>
  a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);

const distance = (a: Box, b: Box): number => Math.hypot(a.x - b.x, a.y - b.y);

const fromOrigin = (boxes: readonly Box[]): Box[] => {
  const left = Math.min(...boxes.map(({ x }) => x));
  const top = Math.min(...boxes.map(({ y }) => y));
  return boxes.map((box) => ({
    ...box,
    x: Math.round(box.x - left),
    y: Math.round(box.y - top),
  }));
};
