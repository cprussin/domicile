// What the shell draws that hint mode labels: its bars' and panels' controls,
// and its windows' titles.

/** What the shell's bars, panels and dialogs are pressed by. */
const CONTROLS = [
  "a[href]",
  "button",
  "input:not([type=hidden])",
  "select",
  "textarea",
  "[role=button]",
  "[role=checkbox]",
  "[role=menuitem]",
  "[role=menuitemcheckbox]",
  "[role=menuitemradio]",
  "[role=option]",
  "[role=radio]",
  "[role=switch]",
  "[role=tab]",
].join(",");

/** A control turned off, natively or as base-ui says so. */
const DISABLED = ":disabled, [data-disabled], [aria-disabled=true]";

/**
 * The controls shown outside the windows, in the document's order. A window's
 * own, such as its Close button, would crowd the labels in its page.
 */
export const controlsOf = (document: Document): readonly HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>(CONTROLS)].filter(
    (control) =>
      control.closest("main") === null &&
      !control.matches(DISABLED) &&
      isReached(document, control),
  );

/** Window `id`'s title bar, or its tab. */
export type WindowTitle = { element: HTMLElement; id: string };

/** The titles shown of every window but `active`, which has the keyboard. */
export const titlesOf = (
  document: Document,
  active: string | undefined,
): readonly WindowTitle[] =>
  [
    ...document.querySelectorAll<HTMLElement>("[data-focus][data-window]"),
  ].flatMap((element) => {
    const id = element.dataset.window;
    return id === undefined || id === active || !isReached(document, element)
      ? []
      : [{ element, id }];
  });

/**
 * The sheet over a tile or a float that a drag with Super held grabs. It is up
 * while the chord that shows the labels is still down.
 */
const GRABS = "[aria-hidden][data-window]";

/** Whether a press in the middle of `element` lands on it. */
const isReached = (document: Document, element: HTMLElement): boolean => {
  const { height, width, x, y } = element.getBoundingClientRect();
  return (
    height > 0 &&
    width > 0 &&
    element.checkVisibility({ opacityProperty: true }) &&
    element.contains(
      document
        .elementsFromPoint(x + width / 2, y + height / 2)
        .find((hit) => !hit.matches(GRABS)) ?? null,
    )
  );
};
