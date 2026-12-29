// Which of a great many files are on the page: those in sight, and some around
// them.

/** How the files are laid out: `pitch` is from one row's top to the next's. */
export type Layout = { columns: number; pitch: number };

/** From the file `from` up to, but not with, the file `to`. */
export type Range = { from: number; to: number };

/** What is in sight, in pixels from the top of the first file. */
export type Sight = { bottom: number; top: number };

/** With no more files than this, all are on the page. */
export const FEW = 400;

/** How many rows are on the page above what is in sight, and below. */
const AROUND = 30;

/** With fewer rows left than this before the page's last, more are added. */
const LEAST = 10;

/** Rows from `first` to `last` and those around them, of `count` files. */
const aroundRows = (
  first: number,
  last: number,
  { columns }: Layout,
  count: number,
): Range => ({
  from: Math.max(first - AROUND, 0) * columns,
  to: Math.min((last + AROUND + 1) * columns, count),
});

/** The files around the one at `index`. */
export const rangeAround = (
  index: number,
  layout: Layout,
  count: number,
): Range => {
  const row = Math.floor(index / layout.columns);
  return aroundRows(row, row, layout, count);
};

/** The files to show for `sight`: `current` while it has enough around it. */
export const rangeFor = (
  { bottom, top }: Sight,
  layout: Layout,
  count: number,
  current: Range,
): Range => {
  const { columns, pitch } = layout;
  const lastRow = Math.ceil(count / columns) - 1;
  const rowAt = (y: number) =>
    Math.min(Math.max(Math.floor(y / pitch), 0), lastRow);
  const [first, last] = [rowAt(top), rowAt(bottom)];
  const enough =
    current.from % columns === 0 &&
    current.from <= Math.max(first - LEAST, 0) * columns &&
    current.to >= Math.min((last + LEAST + 1) * columns, count);
  return enough ? current : aroundRows(first, last, layout, count);
};

/** The room, in pixels, that the files not on the page leave. */
export const roomOf = (
  { from, to }: Range,
  { columns, pitch }: Layout,
  count: number,
): { above: number; below: number } => ({
  above: (from / columns) * pitch,
  below: (Math.ceil(count / columns) - Math.ceil(to / columns)) * pitch,
});
