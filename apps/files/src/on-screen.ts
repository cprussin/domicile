// Where the files are in the window, which only the page knows. Of a great many,
// only those around what is in sight are on it (`useInWindow.ts`).

import { columnsOf } from "./grid-step";
import type { Layout } from "./in-window";

/** The box the files are in. */
const boxOf = (scroller: HTMLElement | null) =>
  scroller?.querySelector<HTMLElement>('[role="listbox"]');

/** The files on the page, in order. */
const filesIn = (scroller: HTMLElement | null): HTMLCollection | undefined =>
  boxOf(scroller)?.children;

/** How many files are before the first on the page. */
const beforeIn = (scroller: HTMLElement | null): number =>
  Number(boxOf(scroller)?.dataset.from ?? 0);

/** How the files in `box` are laid out, if it has rows enough to tell. */
export const layoutIn = (box: HTMLElement): Layout | undefined => {
  const columns = columnsOf(topsOf(box.children));
  const [first, second] = [box.children[0], box.children[columns]];
  const pitch =
    first === undefined || second === undefined
      ? 0
      : second.getBoundingClientRect().top - first.getBoundingClientRect().top;
  return pitch > 0 ? { columns, pitch } : undefined;
};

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
    const before = beforeIn(scroller);
    return {
      first: before + first,
      last: before + Math.max(past - 1, first),
    };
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

/** Scrolls the file at `index` to a side of the window, or the middle. */
export const scrollTo = (
  scroller: HTMLElement | null,
  index: number | undefined,
  block: ScrollLogicalPosition,
) => {
  const box = boxOf(scroller);
  if (index !== undefined && scroller !== null && box) {
    const file = box.children[index - beforeIn(scroller)];
    if (file === undefined) {
      // On the page only once it is in sight.
      const { height, top } = scroller.getBoundingClientRect();
      const rows = Math.floor(index / columnsShown(scroller));
      const pitch = Number(box.dataset.pitch);
      const offset = { center: height / 2, end: height, nearest: 0, start: 0 };
      scroller.scrollBy({
        top:
          box.getBoundingClientRect().top - top + rows * pitch - offset[block],
      });
    } else {
      file.scrollIntoView({ block });
    }
  }
};

/** The file shown at `path`. */
export const fileAt = (
  scroller: HTMLElement | null,
  path: string,
): HTMLElement | null | undefined =>
  scroller?.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`);
