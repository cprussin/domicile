// Focus on the list's rows, for when the control that had it goes.

/** Focuses the row `id`'s link, if the row is in `list`. */
export const focusRow = (list: HTMLElement, id: string): void => {
  rowsIn(list)
    .find((row) => row.dataset.entryId === id)
    ?.querySelector<HTMLElement>("[data-row-link]")
    ?.focus();
};

/**
 * Focuses the row after `id`'s, else the one before, else `list`, if focus is
 * on nothing that will stay: the page, `id`'s row, or a hidden bar.
 */
export const focusPastRow = (list: HTMLElement, id: string): void => {
  if (isFocusGoing()) {
    const rows = rowsIn(list);
    const at = rows.findIndex((row) => row.dataset.entryId === id);
    const staying = (row: HTMLElement) => row.dataset.leaving === undefined;
    const next =
      rows.slice(at + 1).find(staying) ?? rows.slice(0, at).findLast(staying);
    (next?.querySelector<HTMLElement>("[data-row-link]") ?? list).focus({
      preventScroll: true,
    });
  }
};

const rowsIn = (list: HTMLElement): HTMLElement[] => [
  ...list.querySelectorAll<HTMLElement>("[data-entry-id]"),
];

const isFocusGoing = (): boolean => {
  const { activeElement } = document;
  return (
    activeElement === null ||
    activeElement === document.body ||
    activeElement.closest("[data-leaving], [inert]") !== null
  );
};
