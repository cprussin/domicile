// What Copy puts on the clipboard from a page's pick mode: the page, the
// note, and each element picked, as plain text to paste to an agent or a
// person. Holds no page content but the names a screen reader would say.

import type { DomicilePointedElement } from "@domicile-desktop/sdk/domicile-host";

/** The longest an element's name or tag is shown before it is cut short. */
const NAME_LENGTH = 80;

/** The longest a selector is quoted: a longer one is left out, as half finds nothing. */
const SELECTOR_LENGTH = 300;

/** An element picked from a page, and where it is now. */
export type PagePick = {
  /** Where it is, or was when it was last drawn, in the view's CSS pixels. */
  box: DOMRectReadOnly;
  /** False once the page dropped it or stopped laying it out. */
  drawn: boolean;
  element: DomicilePointedElement;
};

type Picked = {
  /** The page's address, trimmed by {@link pickedPlace}. */
  address: string;
  /**
   * Whether the window is private, which no agent can act in: its text names
   * neither the window nor any ref.
   */
  isPrivate: boolean;
  note: string;
  picks: readonly PagePick[];
  /** The window's `list-windows` id, once the desktop has listed it. */
  window: string | undefined;
};

export const pickedText = ({
  address,
  isPrivate,
  note,
  picks,
  window,
}: Picked): string => {
  const from = `From ${pickedPlace(address)}`;
  return [
    isPrivate || window === undefined ? from : `${from} (window ${window})`,
    ...(note.trim() === "" ? [] : [note.trim()]),
    picks
      .flatMap((pick, index) => pickLines(pick, index + 1, isPrivate))
      .join("\n"),
  ].join("\n\n");
};

/**
 * `address` without what it may carry of the user's: its query, fragment and
 * password, and all but the scheme of one that is no place, such as `data:`. As
 * it is before the window has one.
 */
export const pickedPlace = (address: string): string =>
  URL.canParse(address) ? placeOfUrl(new URL(address)) : address;

const placeOfUrl = ({ origin, pathname, protocol }: URL): string => {
  if (protocol === "file:") {
    return `file://${pathname}`;
  } else if (origin === "null" || protocol === "blob:") {
    return protocol;
  } else {
    return `${origin}${pathname}`;
  }
};

/** What kind of element it is: its role, or its tag when it has none. */
export const kindOf = ({
  role,
  tag,
}: Pick<DomicilePointedElement, "role" | "tag">): string =>
  role === "" || role === "generic" || role === "none" ? lineOf(tag) : role;

/** An element as a list names it: by its name, or else its kind. */
export const labelOf = (element: DomicilePointedElement): string =>
  element.name === "" ? titled(kindOf(element)) : lineOf(element.name);

/** A role or tag as a label starts it, such as "Button" for `button`. */
export const titled = (kind: string): string =>
  `${kind.slice(0, 1).toUpperCase()}${kind.slice(1)}`;

const pickLines = (
  { box, drawn, element }: PagePick,
  number: number,
  isPrivate: boolean,
): string[] => {
  // One with invisible characters could not be told from what it shows.
  const selector = element.selectors.find(
    (one) =>
      one.length <= SELECTOR_LENGTH && lineOf(one, SELECTOR_LENGTH) === one,
  );
  const found = [
    ...(isPrivate || !drawn ? [] : [`ref ${element.ref}`]),
    ...(selector === undefined ? [] : [`selector ${JSON.stringify(selector)}`]),
  ];
  return [
    `${number.toString()}. ${kindOf(element)}${element.name === "" ? "" : ` ${JSON.stringify(lineOf(element.name))}`}`,
    ...(found.length === 0 ? [] : [`   ${found.join(", ")}`]),
    ...(drawn ? [`   ${placeOf(box)}`] : []),
  ];
};

const placeOf = ({ height, width, x, y }: DOMRectReadOnly): string => {
  const [w, h, left, top] = [width, height, x, y].map((length) =>
    Math.round(length).toString(),
  );
  return `${w} × ${h} at ${left}, ${top}`;
};

/**
 * The page's words as one line without invisible characters, so they can't pass
 * for more, cut short.
 */
const lineOf = (name: string, longest = NAME_LENGTH): string => {
  const characters = [
    ...name
      .replaceAll(/\s+/gu, " ")
      .replaceAll(/[\p{Cc}\p{Cf}]/gu, "")
      .trim(),
  ];
  return characters.length > longest
    ? `${characters.slice(0, longest).join("")}…`
    : characters.join("");
};
