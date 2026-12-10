// What a browser window's pick mode puts on the clipboard: the page, the
// window, a note, and the elements picked, as plain text for an agent to read.
// Nothing of the page's text or form values is in it, and the address loses
// whatever it carries after the path.

import type {
  ElementAtPoint,
  ElementBox,
} from "@domicile-desktop/sdk/desktop/browser";

/** What Copy is made from. */
export type PickBundle = {
  /** The page's address, as the window shows it; trimmed here. */
  address: string;
  note: string;
  /** In the order they were picked. */
  picks: readonly ElementAtPoint[];
  /** The engine's id for the browser window. */
  window: string;
};

/**
 * `address` without its query, fragment, user name or password: a token in a
 * query string never leaves on the clipboard. A local file keeps its path,
 * so the agent knows which file it is. Any other address with no origin of
 * its own, such as `data:` or `about:blank`, and a `blob:` one, keep only
 * their scheme, since what follows can be the page itself.
 */
const pageAddressOf = (address: string): string => {
  const url = new URL(address);
  if (url.protocol === "file:") {
    return `file://${url.pathname}`;
  } else if (url.origin === "null" || url.protocol === "blob:") {
    return url.protocol;
  } else {
    return `${url.origin}${url.pathname}`;
  }
};

/**
 * `picks` with `element` added at the end, or taken out if it is already
 * there. Two answers are the same element when their best selectors are the
 * same, since each matched one element alone when it was read.
 */
export const togglePick = (
  picks: readonly ElementAtPoint[],
  element: ElementAtPoint,
): readonly ElementAtPoint[] =>
  picks.some((pick) => isSameElement(pick, element))
    ? picks.filter((pick) => !isSameElement(pick, element))
    : [...picks, element];

/** The text Copy puts on the clipboard for `bundle`. */
export const bundleFor = (bundle: PickBundle): string =>
  [
    `Page: ${pageAddressOf(bundle.address)}`,
    `Window: ${bundle.window}`,
    ...(bundle.note.trim() === "" ? [] : [`Note: ${bundle.note.trim()}`]),
    "",
    ...bundle.picks.map(
      (pick, index) =>
        `${(index + 1).toString()}. ${pick.tag} ${bestSelectorOf(pick)} ${boxOf(pick.box)}`,
    ),
  ].join("\n");

/** The selector a pick is known by, first of its list. */
export const bestSelectorOf = (element: ElementAtPoint): string => {
  const [best] = element.selectors;
  if (best === undefined) {
    throw new Error("pick bundle: an element with no selector");
  } else {
    return best;
  }
};

const isSameElement = (one: ElementAtPoint, other: ElementAtPoint): boolean =>
  bestSelectorOf(one) === bestSelectorOf(other);

/** Where a pick was in the view when it was picked, in whole CSS pixels. */
const boxOf = (box: ElementBox): string =>
  `at ${Math.round(box.x).toString()},${Math.round(box.y).toString()} size ${Math.round(box.width).toString()}x${Math.round(box.height).toString()}`;
