// Which entries are picked, by path.

export type Selection = {
  readonly paths: ReadonlySet<string>;
  /** Where a range starts: the entry last picked without Shift. */
  readonly anchor: string | undefined;
  /** The entry the keys move from: the one picked last, or none picked. */
  readonly at: string | undefined;
};

export const NONE_PICKED: Selection = {
  anchor: undefined,
  at: undefined,
  paths: new Set(),
};

export const pickedOnly = (path: string): Selection => ({
  anchor: path,
  at: path,
  paths: new Set([path]),
});

/** None picked, but with `path` where the keys move from. */
export const cursorAt = (path: string | undefined): Selection => ({
  anchor: path,
  at: path,
  paths: NONE_PICKED.paths,
});

/** All of `order`, with its last as the one picked last. */
export const pickedAll = (order: readonly string[]): Selection => ({
  anchor: order[0],
  at: order.at(-1),
  paths: new Set(order),
});

/** `selection` with `path` added, or taken off if it was in it. */
export const toggled = (selection: Selection, path: string): Selection => ({
  anchor: path,
  at: path,
  paths: selection.paths.symmetricDifference(new Set([path])),
});

/** Every entry of `order` from the anchor to `path`. */
export const extendedTo = (
  { anchor }: Selection,
  order: readonly string[],
  path: string,
): Selection => {
  const from = anchor === undefined ? -1 : order.indexOf(anchor);
  const to = order.indexOf(path);
  return from === -1
    ? pickedOnly(path)
    : {
        anchor,
        at: path,
        paths: new Set(order.slice(Math.min(from, to), Math.max(from, to) + 1)),
      };
};

/** `selection` without entries not in `order`: itself if all are. */
export const within = (
  selection: Selection,
  order: readonly string[],
): Selection => {
  const there = new Set(order);
  if (
    selection.paths.isSubsetOf(there) &&
    (selection.at === undefined || there.has(selection.at))
  ) {
    return selection;
  } else {
    const paths = selection.paths.intersection(there);
    const kept = (path: string | undefined) =>
      path !== undefined && there.has(path) ? path : [...paths].at(-1);
    return { anchor: kept(selection.anchor), at: kept(selection.at), paths };
  }
};
