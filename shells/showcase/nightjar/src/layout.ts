// Where a session's panes go: a tree of splits, measured in the screen's cells.

import type { Box } from "@domicile-desktop/sdk/desktop/windows";

export enum Split {
  /** The second pane is on the right. */
  Beside,
  /** The second pane is underneath. */
  Below,
}

enum TreeKind {
  Pane,
  Pair,
}

const Tree = {
  /** `ratio` is the first's share of the room. */
  Pair: (split: Split, ratio: number, first: Tree, second: Tree) => ({
    first,
    kind: TreeKind.Pair as const,
    ratio,
    second,
    split,
  }),
  Pane: (id: string) => ({ id, kind: TreeKind.Pane as const }),
};

type Pair = {
  kind: TreeKind.Pair;
  split: Split;
  ratio: number;
  first: Tree;
  second: Tree;
};

export type Tree = { kind: TreeKind.Pane; id: string } | Pair;

/** Boxes in cells, by pane. */
export type Placed = ReadonlyMap<string, Box>;

/** The panes in `tree`, first to last. */
export const panesOf = (tree: Tree | undefined): readonly string[] => {
  switch (tree?.kind) {
    case undefined: {
      return [];
    }
    case TreeKind.Pane: {
      return [tree.id];
    }
    case TreeKind.Pair: {
      return [...panesOf(tree.first), ...panesOf(tree.second)];
    }
  }
};

export const placedIn = (tree: Tree | undefined, area: Box): Placed => {
  switch (tree?.kind) {
    case undefined: {
      return new Map();
    }
    case TreeKind.Pane: {
      return new Map([[tree.id, area]]);
    }
    case TreeKind.Pair: {
      const [first, second] = halves(tree, area);
      return new Map([
        ...placedIn(tree.first, first),
        ...placedIn(tree.second, second),
      ]);
    }
  }
};

/** The room each side of `pair` gets, in whole cells. */
const halves = (
  { ratio, split }: Pick<Pair, "ratio" | "split">,
  area: Box,
): readonly [Box, Box] => {
  switch (split) {
    case Split.Beside: {
      const width = Math.round(area.width * ratio);
      return [
        { ...area, width },
        { ...area, width: area.width - width, x: area.x + width },
      ];
    }
    case Split.Below: {
      const height = Math.round(area.height * ratio);
      return [
        { ...area, height },
        { ...area, height: area.height - height, y: area.y + height },
      ];
    }
  }
};

/** A cell's height over its width. */
const CELL_SHAPE = 20 / 9;

/**
 * `tree` with a pane for `id` split off `beside`'s, or off everything when that
 * is not in it: along the longer side, unless `split` says which.
 */
export const withPane = (
  tree: Tree | undefined,
  beside: string | undefined,
  id: string,
  split: Split | undefined,
  area: Box,
): Tree => {
  if (tree === undefined) {
    return Tree.Pane(id);
  } else {
    const box =
      beside === undefined ? undefined : placedIn(tree, area).get(beside);
    const { height, width } = box ?? area;
    const longer = width > height * CELL_SHAPE ? Split.Beside : Split.Below;
    const pair = (first: Tree) =>
      Tree.Pair(split ?? longer, 0.5, first, Tree.Pane(id));
    return box === undefined
      ? pair(tree)
      : mapPanes(tree, (pane) =>
          pane === beside ? pair(Tree.Pane(pane)) : Tree.Pane(pane),
        );
  }
};

const mapPanes = (tree: Tree, change: (id: string) => Tree): Tree => {
  switch (tree.kind) {
    case TreeKind.Pane: {
      return change(tree.id);
    }
    case TreeKind.Pair: {
      return {
        ...tree,
        first: mapPanes(tree.first, change),
        second: mapPanes(tree.second, change),
      };
    }
  }
};

/** `tree` with `id`'s room given back to what it was split from. */
export const withoutPane = (
  tree: Tree | undefined,
  id: string,
): Tree | undefined => {
  switch (tree?.kind) {
    case undefined: {
      return undefined;
    }
    case TreeKind.Pane: {
      return tree.id === id ? undefined : tree;
    }
    case TreeKind.Pair: {
      const first = withoutPane(tree.first, id);
      const second = withoutPane(tree.second, id);
      if (first === undefined) {
        return second;
      } else if (second === undefined) {
        return first;
      } else {
        return { ...tree, first, second };
      }
    }
  }
};

export const swapped = (
  tree: Tree | undefined,
  one: string,
  other: string,
): Tree | undefined =>
  tree === undefined
    ? undefined
    : mapPanes(tree, (id) => {
        if (id === one) {
          return Tree.Pane(other);
        } else {
          return Tree.Pane(id === other ? one : id);
        }
      });

export enum Direction {
  Left,
  Down,
  Up,
  Right,
}

/** The pane next to `id` that way, nearest its middle. */
export const neighborOf = (
  placed: Placed,
  id: string,
  direction: Direction,
): string | undefined => {
  const from = placed.get(id);
  const [nearest] =
    from === undefined
      ? []
      : [...placed]
          .filter(([, box]) => touches(from, box, direction))
          .toSorted(
            ([, a], [, b]) =>
              offset(from, a, direction) - offset(from, b, direction),
          );
  return nearest?.[0];
};

const isAcross = (direction: Direction): boolean =>
  direction === Direction.Left || direction === Direction.Right;

/** Whether `to` shares `from`'s edge on that side. */
const touches = (from: Box, to: Box, direction: Direction): boolean => {
  const level = isAcross(direction)
    ? to.y < from.y + from.height && from.y < to.y + to.height
    : to.x < from.x + from.width && from.x < to.x + to.width;
  switch (direction) {
    case Direction.Left: {
      return level && to.x + to.width === from.x;
    }
    case Direction.Right: {
      return level && from.x + from.width === to.x;
    }
    case Direction.Up: {
      return level && to.y + to.height === from.y;
    }
    case Direction.Down: {
      return level && from.y + from.height === to.y;
    }
  }
};

const offset = (from: Box, to: Box, direction: Direction): number =>
  isAcross(direction)
    ? Math.abs(from.y + from.height / 2 - to.y - to.height / 2)
    : Math.abs(from.x + from.width / 2 - to.x - to.width / 2);

/** The least of a pane, in cells. */
const LEAST = { height: 4, width: 12 };

/** Which half of a pair a pane is in. */
export enum Half {
  First,
  Second,
}

/**
 * `tree` with the edge nearest `id` moved `cells` that way: the innermost
 * split around it that runs across the direction, with `id` in `half` if given.
 */
export const pulled = (
  tree: Tree | undefined,
  id: string,
  direction: Direction,
  cells: number,
  area: Box,
  half?: Half,
): Tree | undefined => {
  if (tree?.kind !== TreeKind.Pair || !panesOf(tree).includes(id)) {
    return tree;
  } else {
    const [firstRoom, secondRoom] = halves(tree, area);
    const inFirst = panesOf(tree.first).includes(id);
    const inner = inFirst
      ? pulled(tree.first, id, direction, cells, firstRoom, half)
      : pulled(tree.second, id, direction, cells, secondRoom, half);
    const changed = inner !== (inFirst ? tree.first : tree.second);
    if (changed && inner !== undefined) {
      return inFirst ? { ...tree, first: inner } : { ...tree, second: inner };
    } else if (
      (tree.split === Split.Beside) === isAcross(direction) &&
      (half === undefined || (half === Half.First) === inFirst)
    ) {
      const [room, least] = isAcross(direction)
        ? [area.width, LEAST.width]
        : [area.height, LEAST.height];
      const grows =
        direction === Direction.Right || direction === Direction.Down;
      const first = Math.round(room * tree.ratio) + (grows ? cells : -cells);
      return {
        ...tree,
        ratio: Math.min(Math.max(first, least), room - least) / room,
      };
    } else {
      return tree;
    }
  }
};

export enum Arrangement {
  /** The first on the left half, and the rest stacked on the right. */
  Tall,
  Columns,
  Rows,
  /** Each split along its longer side, as panes open. */
  Spiral,
}

/** `ids` laid out afresh. */
export const arranged = (
  ids: readonly string[],
  arrangement: Arrangement,
): Tree | undefined => {
  const [first, ...rest] = ids;
  if (first === undefined) {
    return undefined;
  } else {
    switch (arrangement) {
      case Arrangement.Tall: {
        const stack = evenly(rest, Split.Below);
        return stack === undefined
          ? Tree.Pane(first)
          : Tree.Pair(Split.Beside, 0.5, Tree.Pane(first), stack);
      }
      case Arrangement.Columns: {
        return evenly(ids, Split.Beside);
      }
      case Arrangement.Rows: {
        return evenly(ids, Split.Below);
      }
      case Arrangement.Spiral: {
        return spiral(ids, Split.Beside);
      }
    }
  }
};

const evenly = (ids: readonly string[], split: Split): Tree | undefined => {
  const [first, ...rest] = ids;
  const others = rest.length === 0 ? undefined : evenly(rest, split);
  if (first === undefined) {
    return undefined;
  } else {
    return others === undefined
      ? Tree.Pane(first)
      : Tree.Pair(split, 1 / ids.length, Tree.Pane(first), others);
  }
};

const spiral = (ids: readonly string[], split: Split): Tree | undefined => {
  const [first, ...rest] = ids;
  const others =
    rest.length === 0
      ? undefined
      : spiral(rest, split === Split.Beside ? Split.Below : Split.Beside);
  if (first === undefined) {
    return undefined;
  } else {
    return others === undefined
      ? Tree.Pane(first)
      : Tree.Pair(split, 0.5, Tree.Pane(first), others);
  }
};
