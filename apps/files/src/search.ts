// What the user searches for: words, a filter, or both.

import {
  endingsOf,
  FileKind,
} from "@domicile-desktop/sdk-component-library/file-kind";

import type { Entry, Sort } from "./entry";
import { sorted } from "./entry";
import type { Query } from "./files-wire-types";

export enum Filter {
  Pictures,
  Documents,
  VideoAndAudio,
  ThisWeek,
  Large,
}

export type Sought = { filter: Filter | undefined; text: string };

export const NOTHING_SOUGHT: Sought = { filter: undefined, text: "" };

export const isSearch = ({ filter, text }: Sought): boolean =>
  filter !== undefined || text.trim() !== "";

/** The words of `text`, each of which a find has. */
export const wordsOf = (text: string): readonly string[] =>
  text.split(/\s+/u).filter((word) => word !== "");

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const LARGE_BYTES = 10_000_000;

/** What the service is asked for `sought`, when it is `now`. */
export const queryOf = ({ filter, text }: Sought, now: number): Query => ({
  endings: [],
  ...(filter === undefined ? {} : narrowed(filter, now)),
  text,
});

const narrowed = (filter: Filter, now: number): Partial<Query> => {
  switch (filter) {
    case Filter.Pictures: {
      return { endings: endingsOf(FileKind.Image) };
    }
    case Filter.Documents: {
      return {
        endings: [...endingsOf(FileKind.Document), ...endingsOf(FileKind.Pdf)],
      };
    }
    case Filter.VideoAndAudio: {
      return {
        endings: [...endingsOf(FileKind.Video), ...endingsOf(FileKind.Audio)],
      };
    }
    case Filter.ThisWeek: {
      return { changed_since_ms: now - WEEK_MS };
    }
    case Filter.Large: {
      return { larger_than: LARGE_BYTES };
    }
  }
};

/** `found` by `sort`, those found by name before those by what is in them. */
export const sortedFinds = (
  found: readonly Entry[],
  sort: Sort,
): readonly Entry[] => [
  ...sorted(
    found.filter(({ line }) => line === undefined),
    sort,
  ),
  ...sorted(
    found.filter(({ line }) => line !== undefined),
    sort,
  ),
];

/** `text` in parts, every other one, from the second, one of `words`. */
export const partsOf = (
  text: string,
  words: readonly string[],
): readonly string[] =>
  words.length === 0
    ? [text]
    : text.split(
        new RegExp(`(${words.map((word) => literal(word)).join("|")})`, "iu"),
      );

/** A pattern of `word` itself. */
const literal = (word: string): string =>
  word.replaceAll(/[$()*+./?[\\\]^{|}]/gu, String.raw`\$&`);
