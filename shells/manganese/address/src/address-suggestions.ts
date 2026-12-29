// The suggestions under a browser window's address bar.
//
// What Enter would do comes first, as in Chromium, then the pages the browser
// finds in the profile's history. Before anything is typed, only the pages this
// window has shown.

import type { VisitedPage } from "@domicile-desktop/sdk/desktop/browser";
import type { TypedAddress } from "./typed-address";
import { TypedAddressKind, typedAddress } from "./typed-address";

/** The most lines the list shows; lines past the first few are rarely used. */
const MOST = 6;

/** Which kind of line a suggestion is. */
export enum AddressSuggestionKind {
  Site,
  Search,
  Visited,
}

export const AddressSuggestion = {
  /** Words, and where they would be searched for. */
  Search: (query: string, url: string) => ({
    kind: AddressSuggestionKind.Search as const,
    query,
    url,
  }),
  /** The address the typed line would load. */
  Site: (url: string) => ({ kind: AddressSuggestionKind.Site as const, url }),
  /** A page the user has been to. An untitled one has an empty `title`. */
  Visited: (url: string, title: string) => ({
    kind: AddressSuggestionKind.Visited as const,
    title,
    url,
  }),
};

export type AddressSuggestion = ReturnType<
  (typeof AddressSuggestion)[keyof typeof AddressSuggestion]
>;

/**
 * The suggestions for `typed`: `found`, the visited pages the browser finds for
 * it, or for an empty line `shown`, the addresses the window has shown, oldest
 * first.
 *
 * An address shown again is offered once, at its latest visit.
 */
export const addressSuggestions = (
  typed: string,
  shown: readonly string[],
  found: readonly VisitedPage[],
): readonly AddressSuggestion[] => {
  const typedAction = typedAddress(typed);
  return typedAction === undefined
    ? [...new Set([...shown].reverse())]
        .slice(0, MOST)
        .map((url) => AddressSuggestion.Visited(url, ""))
    : [
        suggestionFor(typedAction),
        ...found
          .filter(({ url }) => !isSamePage(url, typedAction.url))
          .map(({ title, url }) => AddressSuggestion.Visited(url, title)),
      ].slice(0, MOST);
};

/**
 * Whether two addresses are one, however they are spelled: the history has
 * `https://example.com/` for the line `example.com`.
 */
export const isSamePage = (one: string, other: string): boolean =>
  URL.canParse(one) &&
  URL.canParse(other) &&
  new URL(one).href === new URL(other).href;

/** The typed line's own action as a suggestion. */
const suggestionFor = (action: TypedAddress): AddressSuggestion => {
  switch (action.kind) {
    case TypedAddressKind.Site: {
      return AddressSuggestion.Site(action.url);
    }
    case TypedAddressKind.Search: {
      return AddressSuggestion.Search(action.query, action.url);
    }
  }
};
