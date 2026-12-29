import type { PageRange, PrintedPage } from "@domicile-desktop/sdk/portal";

/** A page to print: its number in the document, counted from 1. */
export type PickedPage = { number: number; size: PrintedPage };

/** `pages` that `ranges` name, in order; every one when they name none. */
export const pickedPages = (
  pages: readonly PrintedPage[],
  ranges: readonly PageRange[],
): readonly PickedPage[] =>
  pages
    .map((size, index) => ({ number: index + 1, size }))
    .filter(
      ({ number }) =>
        ranges.length === 0 ||
        ranges.some(({ first, last }) => first <= number && number <= last),
    );

/** The paper `pages` take, `copies` times. Each copy starts a new sheet. */
export const sheetsOfPaper = (
  pages: number,
  twoSided: boolean,
  copies: number,
): number => Math.ceil(pages / (twoSided ? 2 : 1)) * copies;
