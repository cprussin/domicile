// Where a display profile's monitors sit on the desktop, and where one lands
// when it is dragged or moved with the keyboard.

import type { DisplayTransform, Placement } from "./config-schema";
import type { Monitor } from "./host";

/** A rectangle on the desktop, in logical pixels. */
export type Box = { height: number; width: number; x: number; y: number };

export type Direction = "down" | "left" | "right" | "up";

/** A place on the desktop, as a profile writes it. */
export type Point = readonly [number, number];

/** The mode a monitor that isn't plugged in is drawn at. */
const ASSUMED_MODE = [1920, 1080] as const;

/** The share of a monitor's edge that touches its neighbor, at least. */
const LEAST_TOUCHING = 1 / 8;

/** The most two edges that touch are apart, as each is rounded. */
const SEAM = 1;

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
    return fromOrigin(
      boxes.with(index, nearestSpot(at, boxes.toSpliced(index, 1))),
    );
  }
};

/**
 * Where to put a profile's monitors so they still touch, after the one at
 * `index` changed its size or was turned on or off: the pointer can't cross a
 * gap. `undefined` for each that is off.
 *
 * `undefined` where nothing should move: they still touch, they were apart
 * before, the desktop places them all, or one's size isn't known.
 */
export const rejoined = (
  before: readonly Placement[],
  after: readonly Placement[],
  index: number,
  monitors: readonly Monitor[],
): (Point | undefined)[] | undefined => {
  const was = litBoxes(before, monitors);
  const is = litBoxes(after, monitors);
  if (
    after.every(
      ({ enabled, position }) => !enabled || position === undefined,
    ) ||
    [...before, ...after].some(
      (placement) =>
        placement.enabled && modeOf(placement, monitors) === undefined,
    ) ||
    !areJoined([...was.values()]) ||
    areJoined([...is.values()])
  ) {
    return undefined;
  } else {
    const places = new Map<number, Box>();
    const waiting = moveAside(was, is, index);
    while (waiting.size > 0) {
      const [at, box] = nextToPlace(waiting, [...places.values()]);
      places.set(at, box);
      waiting.delete(at);
    }
    const joined = fromOrigin([...places.values()]);
    const points = new Map(
      [...places.keys()].map((at, place): [number, Point | undefined] => {
        const box = joined[place];
        return [at, box === undefined ? undefined : [box.x, box.y]];
      }),
    );
    return after.map((_, at) => points.get(at));
  }
};

/** The boxes of the `placements` that are on, by their index. */
const litBoxes = (
  placements: readonly Placement[],
  monitors: readonly Monitor[],
): Map<number, Box> => {
  const lit = placements.flatMap((placement, at) =>
    placement.enabled ? [{ at, placement }] : [],
  );
  const boxes = arranged(
    lit.map(({ placement }) => placement),
    monitors,
  );
  return new Map(
    lit.flatMap(({ at }, place) => {
      const box = boxes[place];
      return box === undefined ? [] : [[at, box]];
    }),
  );
};

/**
 * The boxes of `is` where they were, those past the right or bottom of the one
 * at `index` moved by what it grew or shrank. That one comes first, so the
 * others make way for it, but last if it was just turned on.
 */
const moveAside = (
  was: ReadonlyMap<number, Box>,
  is: ReadonlyMap<number, Box>,
  index: number,
): Map<number, Box> => {
  const old = was.get(index);
  const changed = is.get(index);
  const others = [...is]
    .filter(([at]) => at !== index)
    .map(([at, box]): [number, Box] => {
      const { x, y } = was.get(at) ?? box;
      return [
        at,
        old === undefined || changed === undefined
          ? { ...box, x, y }
          : {
              ...box,
              x: x >= right(old) - SEAM ? x + changed.width - old.width : x,
              y: y >= bottom(old) - SEAM ? y + changed.height - old.height : y,
            },
      ];
    });
  if (changed === undefined) {
    return new Map(others);
  } else {
    return new Map(
      old === undefined
        ? [...others, [index, changed]]
        : [[index, changed], ...others],
    );
  }
};

/** The next of `waiting` to place beside `placed`: one that touches it, or else the nearest. */
const nextToPlace = (
  waiting: ReadonlyMap<number, Box>,
  placed: readonly Box[],
): [number, Box] => {
  const [next] = [...waiting]
    .map(([at, box]) => {
      const spot = fits(box, placed) ? box : nearestSpot(box, placed);
      return { at, moved: distance(spot, box), spot };
    })
    .toSorted((a, b) => a.moved - b.moved);
  if (next === undefined) {
    throw new Error("no monitor is waiting for a place");
  } else {
    return [next.at, next.spot];
  }
};

/** Whether every box can be reached from the first across touching edges. */
const areJoined = (boxes: readonly Box[]): boolean => {
  const placed = boxes.slice(0, 1);
  const waiting = new Set(boxes.slice(1));
  for (const box of placed) {
    for (const other of waiting) {
      if (touches(other, box)) {
        placed.push(other);
        waiting.delete(other);
      }
    }
  }
  return (
    waiting.size === 0 &&
    !boxes.some((box, at) =>
      boxes.slice(at + 1).some((other) => covers(box, other)),
    )
  );
};

/** Whether `box` touches one of `placed` and covers none of them. */
const fits = (box: Box, placed: readonly Box[]): boolean =>
  !placed.some((other) => covers(box, other)) &&
  (placed.length === 0 || placed.some((other) => touches(box, other)));

/** Whether `a` and `b` overlap by more than rounding. */
const covers = (a: Box, b: Box): boolean => {
  const { across, down } = shared(a, b);
  return across > SEAM && down > SEAM;
};

/** Whether the pointer can cross between `a` and `b`. */
const touches = (a: Box, b: Box): boolean => {
  const { across, down } = shared(a, b);
  return (across >= -SEAM && down > SEAM) || (down >= -SEAM && across > SEAM);
};

/** How long `a` and `b` overlap on each axis, or less than 0 for a gap. */
const shared = (a: Box, b: Box): { across: number; down: number } => ({
  across: Math.min(right(a), right(b)) - Math.max(a.x, b.x),
  down: Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y),
});

/** The free place against one of `others` nearest `box`, or its own with none. */
const nearestSpot = (box: Box, others: readonly Box[]): Box => {
  const [nearest] = [
    ...spotsBeside(box, others),
    ...spotsAboveAndBelow(box, others),
  ].toSorted((a, b) => distance(a, box) - distance(b, box));
  return nearest ?? box;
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
  placement: Placement,
  monitors: readonly Monitor[],
): Pick<Box, "height" | "width"> => {
  const { scale, transform } = placement;
  const [across, down] = modeOf(placement, monitors) ?? ASSUMED_MODE;
  const [width, height] = isTurned(transform) ? [down, across] : [across, down];
  return {
    height: Math.max(1, Math.round((height ?? 0) / scale)),
    width: Math.max(1, Math.round((width ?? 0) / scale)),
  };
};

/** A monitor's mode, or `undefined` for one that isn't plugged in and states none. */
const modeOf = (
  { display, mode }: Placement,
  monitors: readonly Monitor[],
): readonly (number | undefined)[] | undefined =>
  mode ?? monitors.find(({ names }) => names.includes(display))?.mode;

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
