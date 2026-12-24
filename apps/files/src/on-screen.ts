// Where the files are in the window, which only the page knows.

import { columnsOf } from "./grid-step";

/** The files shown, in order. */
const filesIn = (scroller: HTMLElement | null): HTMLCollection | undefined =>
  scroller?.querySelector('[role="listbox"]')?.children;

/** How many files are beside each other. */
export const columnsShown = (scroller: HTMLElement | null): number =>
  columnsOf(topsOf(filesIn(scroller)));

/** The top of each of `files`, measured only as far as asked. */
function* topsOf(files: HTMLCollection | undefined) {
  for (const file of files ?? []) {
    yield file.getBoundingClientRect().top;
  }
}

/** The first and last file wholly in sight. */
export const screenOf = (
  scroller: HTMLElement | null,
): { first: number; last: number } => {
  const files = filesIn(scroller);
  if (scroller === null || files === undefined || files.length === 0) {
    return { first: 0, last: 0 };
  } else {
    const { bottom, top } = scroller.getBoundingClientRect();
    // A list's column names stay over its files.
    const head = scroller.querySelector("[data-head]");
    const start = top + (head?.getBoundingClientRect().height ?? 0);
    const from = firstWhere(files, (rect) => rect.top >= start - 1);
    const past = firstWhere(files, (rect) => rect.bottom > bottom + 1);
    const first = Math.min(from, files.length - 1);
    return { first, last: Math.max(past - 1, first) };
  }
};

/** The first of `files`, which go down the page, that `is` true of. */
const firstWhere = (
  files: HTMLCollection,
  is: (rect: DOMRect) => boolean,
): number => {
  let [low, high] = [0, files.length];
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const file = files[middle];
    if (file !== undefined && is(file.getBoundingClientRect())) {
      high = middle;
    } else {
      low = middle + 1;
    }
  }
  return low;
};

/** Scrolls the file at `path` to a side of the window, or the middle. */
export const scrollTo = (
  scroller: HTMLElement | null,
  path: string | undefined,
  block: ScrollLogicalPosition,
) => {
  if (path !== undefined) {
    fileAt(scroller, path)?.scrollIntoView({ block });
  }
};

/** The file shown at `path`. */
export const fileAt = (
  scroller: HTMLElement | null,
  path: string,
): HTMLElement | null | undefined =>
  scroller?.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`);
