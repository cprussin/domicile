import type {
  DomicilePageElement,
  DomicilePointedElement,
} from "@domicile-desktop/sdk/domicile-host";

import { kindOf, labelOf } from "./picked-text";

/** How much of a page hiding a pick takes with it. */
export enum HideReach {
  Picked = "Picked",
  Similar = "Similar",
  /** The elements around the picks. See {@link sectionAround}. */
  Section = "Section",
}

/** What `<webview>.hideElement` takes. */
export type HiddenPart = { name: string; selector: string };

/**
 * Whether `element` can be hidden: not the page itself, and not one in a
 * shadow tree, which no selector reaches.
 */
export const isHideable = ({
  selectors,
  tag,
}: Pick<DomicilePointedElement, "selectors" | "tag">): boolean =>
  selectors.length > 0 && !isWholePage(tag);

/**
 * What hiding `elements` hides, each selector once. For
 * {@link HideReach.Section}, `elements` are the sections.
 */
export const hiddenParts = (
  reach: HideReach,
  elements: readonly DomicilePointedElement[],
): readonly HiddenPart[] => {
  const parts = new Map<string, HiddenPart>();
  for (const element of elements.filter(isHideable)) {
    const part = partOf(reach, element);
    if (!parts.has(part.selector)) {
      parts.set(part.selector, part);
    }
  }
  return [...parts.values()];
};

/**
 * The ref of the nearest element that holds more than `element`: one bigger
 * than a wrapper drawn around it. None when that is the whole page.
 */
export const sectionAround = ({
  ancestors,
  box,
}: Pick<DomicilePointedElement, "ancestors" | "box">): string | undefined => {
  const section = ancestors.find(
    (around) =>
      isWholePage(around.tag) ||
      around.box.width > box.width + WRAPPER ||
      around.box.height > box.height + WRAPPER,
  );
  return section === undefined || isWholePage(section.tag)
    ? undefined
    : section.ref;
};

const isWholePage = (tag: DomicilePageElement["tag"]): boolean =>
  tag === "body" || tag === "html";

const partOf = (
  reach: HideReach,
  element: DomicilePointedElement,
): HiddenPart =>
  reach === HideReach.Similar && element.similar !== ""
    ? {
        name: `${nameOf(element)}, and everything like it`,
        selector: element.similar,
      }
    : { name: nameOf(element), selector: element.selectors[0] ?? "" };

/**
 * What Settings lists it as. "Div" and "Span" would tell most people nothing,
 * unlike "Button".
 */
const nameOf = (element: DomicilePointedElement): string =>
  element.name === "" && ["div", "span"].includes(kindOf(element))
    ? "Part of the page"
    : labelOf(element);

// How much bigger than an element one around it can be and only wrap it.
const WRAPPER = 16;
