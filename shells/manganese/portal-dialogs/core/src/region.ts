/** An x and a y, or a width and a height, in page pixels. */
export type Pair = readonly [number, number];

/** A rectangle in page pixels: the desktop's logical pixels. */
export type Region = { position: Pair; size: Pair };

/** Where `a` and `b` overlap, or `undefined` when they don't. */
export const overlap = (a: Region, b: Region): Region | undefined => {
  const from: Pair = [
    Math.max(a.position[0], b.position[0]),
    Math.max(a.position[1], b.position[1]),
  ];
  const to: Pair = [
    Math.min(a.position[0] + a.size[0], b.position[0] + b.size[0]),
    Math.min(a.position[1] + a.size[1], b.position[1] + b.size[1]),
  ];
  return from[0] < to[0] && from[1] < to[1] ? rectangle(from, to) : undefined;
};

/** The rectangle with corners `a` and `b`. */
export const rectangle = (a: Pair, b: Pair): Region => ({
  position: [Math.min(a[0], b[0]), Math.min(a[1], b[1])],
  size: [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])],
});

export const clamp = (value: number, least: number, most: number): number =>
  Math.max(least, Math.min(value, most));
