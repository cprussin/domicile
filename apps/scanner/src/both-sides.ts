// Both sides of a stack in a feeder that scans one: the fronts, then the backs
// once the user turns the stack over.

import type { Ran, ScannedPage } from "./scan-job";

type Job = {
  /** Scans the feeder's sheets, giving each page and the sheet it is from. */
  run: (take: (page: ScannedPage, sheet: number) => void) => Promise<Ran>;
  /** Resolves with whether the user turned the stack over. */
  turnedOver: () => Promise<boolean>;
  /** Keeps the pages not put yet, in case the app closes first. */
  hold: (pages: readonly ScannedPage[]) => void;
  /** Takes the pages in order. */
  put: (page: ScannedPage) => void;
  onUneven: (error: Error) => void;
};

/**
 * Puts each sheet's back after its front. The stack is turned over whole, so
 * its last sheet's back comes first. Pages already scanned are put even if the
 * backs fail or are not wanted.
 */
export const scanBothSides = async ({
  hold,
  onUneven,
  put,
  run,
  turnedOver,
}: Job): Promise<void> => {
  const pages: Side[] = [];
  let fronts = 0;
  let backs: number | undefined;
  const take = (side: Side) => {
    pages.push(side);
    hold(inOrder(pages, undefined));
  };
  try {
    const frontsRan = await run((page, sheet) => {
      take({ isBack: false, page, sheet });
    });
    fronts = frontsRan.sheets;
    if (!frontsRan.canceled && fronts > 0 && (await turnedOver())) {
      const backsRan = await run((page, sheet) => {
        take({ isBack: true, page, sheet });
      });
      backs = backsRan.sheets;
      if (!backsRan.canceled && backs !== fronts) {
        onUneven(
          new Error(
            `${String(fronts)} fronts and ${String(backs)} backs were scanned`,
          ),
        );
      }
    }
  } finally {
    for (const page of inOrder(pages, fronts === backs ? fronts : undefined)) {
      put(page);
    }
    hold([]);
  }
};

/** A page, and which sheet of its side's scan it is from. */
type Side = { page: ScannedPage; sheet: number; isBack: boolean };

/**
 * Each front with its back, of `sheets` sheets. When a side was not scanned
 * whole no one can say whose back is whose, so the backs follow the fronts.
 */
const inOrder = (
  pages: readonly Side[],
  sheets: number | undefined,
): ScannedPage[] => {
  const fronts = pages.filter(({ isBack }) => !isBack);
  // The sort is stable, so a sheet's own pages keep their order.
  const backs = pages
    .filter(({ isBack }) => isBack)
    .toSorted((a, b) => b.sheet - a.sheet);
  const ordered =
    sheets === undefined
      ? [...fronts, ...backs]
      : [
          ...fronts,
          ...backs.map((back) => ({ ...back, sheet: sheets - 1 - back.sheet })),
        ].toSorted((a, b) => a.sheet - b.sheet);
  return ordered.map(({ page }) => page);
};
