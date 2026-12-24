// Which rows of a long list to draw: those near the visible part.

/** Where a list is scrolled to, in pages of the rows its scroller fits. */
export type Page = {
  /** How many pages are above the visible part. */
  at: number;
  /** How many rows a page holds, at least one. */
  holds: number;
};

/** The first page of a list that isn't laid out yet. */
export const FIRST_PAGE: Page = { at: 0, holds: 50 };

type Measured = {
  /** How many rows the list has. */
  count: number;
  /** The list's height with all its rows, in pixels. */
  height: number;
  /** How much of the list is above the visible part, in pixels. */
  scrolled: number;
  /** The visible part's height, in pixels. */
  visible: number;
};

/**
 * The page a list of equally high rows is scrolled to, or the first page if
 * the list has no height, as when it is empty or not laid out.
 */
export const pageAt = ({
  count,
  height,
  scrolled,
  visible,
}: Measured): Page => {
  if (height === 0 || visible === 0) {
    return FIRST_PAGE;
  } else {
    const holds = Math.ceil((visible * count) / height);
    const above = (Math.max(scrolled, 0) * count) / height;
    return { at: Math.floor(above / holds), holds };
  }
};

/** A row to draw, and its place in the list. */
type Placed<Row> = { at: number; row: Row };

/**
 * The rows to draw: those on the page, a page before and two after, so
 * scrolling shows no gap. The highlighted row is always drawn, since the box
 * names it and scrolls to it.
 */
export const onScreen = <Row>(
  rows: readonly Row[],
  { at: page, holds }: Page,
  highlighted: number | undefined,
): readonly Placed<Row>[] => {
  // A list that got shorter shows its end until it scrolls there.
  const end = Math.min((page + 3) * holds, rows.length);
  const start = Math.max(Math.min((page - 1) * holds, end - 4 * holds), 0);
  const drawn = placed(rows, start, end);
  if (highlighted === undefined) {
    return drawn;
  } else if (highlighted < start) {
    return [...placed(rows, highlighted, highlighted + 1), ...drawn];
  } else if (highlighted >= end) {
    return [...drawn, ...placed(rows, highlighted, highlighted + 1)];
  } else {
    return drawn;
  }
};

const placed = <Row>(
  rows: readonly Row[],
  start: number,
  end: number,
): readonly Placed<Row>[] =>
  rows.slice(start, end).map((row, offset) => ({ at: start + offset, row }));
