// Compares two texts line by line, as `diff -u` does.

/** The unchanged lines shown around a change. */
const AROUND = 3;

/**
 * The most lines added and removed that are matched up. Past it, everything
 * between the first and last change counts as changed: the time and memory it
 * takes grow with the square of this.
 */
const MOST = 1000;

enum Op {
  Added = "+",
  Kept = " ",
  Removed = "-",
}

type Line = { readonly op: Op; readonly text: string };

export type LineDiff = {
  readonly added: number;
  /** The hunks of a unified diff. */
  readonly lines: readonly string[];
  readonly removed: number;
};

export const lineDiff = (before: string, after: string): LineDiff => {
  const lines = compared(linesOf(before), linesOf(after));
  return {
    added: lines.filter(({ op }) => op === Op.Added).length,
    lines: hunks(lines),
    removed: lines.filter(({ op }) => op === Op.Removed).length,
  };
};

const linesOf = (text: string): readonly string[] => {
  const lines = text.split("\n");
  return lines.at(-1) === "" ? lines.slice(0, -1) : lines;
};

const compared = (
  before: readonly string[],
  after: readonly string[],
): readonly Line[] => {
  const shorter = Math.min(before.length, after.length);
  const start = countWhile(shorter, (index) => before[index] === after[index]);
  const end = countWhile(
    shorter - start,
    (index) => before.at(-1 - index) === after.at(-1 - index),
  );
  const removed = before.slice(start, before.length - end);
  const added = after.slice(start, after.length - end);
  return [
    ...as(Op.Kept, before.slice(0, start)),
    ...(shortestEdit(removed, added) ?? [
      ...as(Op.Removed, removed),
      ...as(Op.Added, added),
    ]),
    ...as(Op.Kept, before.slice(before.length - end)),
  ];
};

const as = (op: Op, lines: readonly string[]): readonly Line[] =>
  lines.map((text) => ({ op, text }));

/** How many of the first `most` indexes hold, up to the first that doesn't. */
const countWhile = (
  most: number,
  holds: (index: number) => boolean,
): number => {
  let count = 0;
  while (count < most && holds(count)) {
    count += 1;
  }
  return count;
};

/**
 * The fewest changes that turn `before` into `after`, by Myers' algorithm, or
 * `undefined` past `MOST` of them.
 *
 * A diagonal `k` is where `k` more lines of `before` than of `after` are
 * used. Each step finds how far along `before` each diagonal gets with one
 * change more.
 */
const shortestEdit = (
  before: readonly string[],
  after: readonly string[],
): readonly Line[] | undefined => {
  const steps: Map<number, number>[] = [];
  let furthest = new Map([[1, 0]]);
  for (let changes = 0; changes <= MOST; changes += 1) {
    steps.push(furthest);
    const next = new Map(furthest);
    for (let k = -changes; k <= changes; k += 2) {
      const from = cameFrom(furthest, k, changes);
      const x = (furthest.get(from) ?? 0) + (from < k ? 1 : 0);
      const run = countWhile(
        Math.min(before.length - x, after.length - x + k),
        (index) => before[x + index] === after[x - k + index],
      );
      next.set(k, x + run);
      if (x + run >= before.length && x + run - k >= after.length) {
        return walkedBack(before, after, steps);
      }
    }
    furthest = next;
  }
  return undefined;
};

/** The diagonal that the furthest way to `k` with `changes` changes is from. */
const cameFrom = (
  furthest: ReadonlyMap<number, number>,
  k: number,
  changes: number,
): number =>
  k === -changes ||
  (k !== changes && (furthest.get(k - 1) ?? 0) < (furthest.get(k + 1) ?? 0))
    ? k + 1
    : k - 1;

/** The lines along the way that `steps` found, from its end. */
const walkedBack = (
  before: readonly string[],
  after: readonly string[],
  steps: readonly ReadonlyMap<number, number>[],
): readonly Line[] => {
  const lines: Line[] = [];
  let x = before.length;
  let y = after.length;
  for (let changes = steps.length - 1; changes >= 0; changes -= 1) {
    const furthest = steps[changes] ?? new Map<number, number>();
    const from = cameFrom(furthest, x - y, changes);
    const startX = changes === 0 ? 0 : (furthest.get(from) ?? 0);
    const startY = changes === 0 ? 0 : startX - from;
    while (x > startX && y > startY) {
      x -= 1;
      y -= 1;
      lines.push({ op: Op.Kept, text: before[x] ?? "" });
    }
    if (x > startX) {
      x -= 1;
      lines.push({ op: Op.Removed, text: before[x] ?? "" });
    } else if (y > startY) {
      y -= 1;
      lines.push({ op: Op.Added, text: after[y] ?? "" });
    }
  }
  return lines.reverse();
};

/** Each change with the lines around it, under where it is in both texts. */
const hunks = (lines: readonly Line[]): readonly string[] => {
  const shown: string[] = [];
  let hunk: Line[] = [];
  let start = { after: 1, before: 1 };
  let at = { after: 1, before: 1 };
  let kept = 0;
  const close = (): void => {
    if (hunk.some(({ op }) => op !== Op.Kept)) {
      const body = kept > AROUND ? hunk.slice(0, AROUND - kept) : hunk;
      const count = (other: Op): number =>
        body.filter(({ op }) => op !== other).length;
      shown.push(
        `@@ -${start.before},${count(Op.Added)} +${start.after},${count(Op.Removed)} @@`,
        ...body.map(({ op, text }) => `${op}${text}`),
      );
    }
  };
  for (const line of lines) {
    if (line.op === Op.Kept) {
      kept += 1;
      hunk.push(line);
      if (hunk.every(({ op }) => op === Op.Kept)) {
        // Before a change, only the last few lines.
        if (hunk.length > AROUND) {
          hunk.shift();
          start = { after: start.after + 1, before: start.before + 1 };
        }
      } else if (kept > AROUND * 2) {
        close();
        hunk = hunk.slice(-AROUND);
        start = {
          after: at.after + 1 - AROUND,
          before: at.before + 1 - AROUND,
        };
      }
    } else {
      kept = 0;
      hunk.push(line);
    }
    at = {
      after: at.after + (line.op === Op.Removed ? 0 : 1),
      before: at.before + (line.op === Op.Added ? 0 : 1),
    };
  }
  close();
  return shown;
};
