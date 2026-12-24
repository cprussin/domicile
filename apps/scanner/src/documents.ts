// The pages scanned, in the documents they will be saved as. Every change
// gives new documents and leaves the old, which undo goes back to. A document
// left with no pages is gone.

import { z } from "zod";

/** Kept while unsaved, so what a field is called must not change. */
const pageSchema = z.object({
  dpi: z.number(),
  height: z.number(),
  id: z.string(),
  path: z.string(),
  /** Quarter turns clockwise since the page was made. */
  turned: z.literal([0, 1, 2, 3]),
  width: z.number(),
});

const documentSchema = z.object({
  id: z.string(),
  /** The name the user gave it, or none for the one files get. */
  name: z.string().optional(),
  pages: z.array(pageSchema).readonly(),
});

export const documentsSchema = z.array(documentSchema).readonly();

export type Page = z.output<typeof pageSchema>;
export type Turned = Page["turned"];
export type Document = z.output<typeof documentSchema>;

export type Documents = readonly Document[];

/** Makes an id no page or document has. */
export type NewId = () => string;

/** Which of the pages in each document to pick. */
export enum Every {
  Odd,
  Even,
}

export const pagesOf = (documents: Documents): Page[] =>
  documents.flatMap(({ pages }) => pages);

/** `pages` at the end of the last document, which there may not be yet. */
export const withPages = (
  documents: Documents,
  pages: readonly Page[],
  newId: NewId,
): Documents => {
  const last = documents.at(-1);
  return last === undefined
    ? tidy([{ id: newId(), name: undefined, pages }])
    : [
        ...documents.slice(0, -1),
        { ...last, pages: [...last.pages, ...pages] },
      ];
};

export const withTurned = (
  documents: Documents,
  ids: ReadonlySet<string>,
  by: 1 | -1,
): Documents =>
  eachPicked(documents, ids, (page) => [
    { ...page, turned: ((page.turned + by + 4) % 4) as Turned },
  ]);

export const withoutPages = (
  documents: Documents,
  ids: ReadonlySet<string>,
): Documents => eachPicked(documents, ids, () => []);

/** A copy of each page after it. */
export const withCopies = (
  documents: Documents,
  ids: ReadonlySet<string>,
  newId: NewId,
): Documents =>
  eachPicked(documents, ids, (page) => [page, { ...page, id: newId() }]);

/** The page `id` with `pages` in its place, such as its two halves. */
export const withReplaced = (
  documents: Documents,
  id: string,
  pages: readonly Page[],
): Documents => eachPicked(documents, new Set([id]), () => pages);

/** `added` after the last of `ids`, or after every page when there are none. */
export const withInserted = (
  documents: Documents,
  ids: ReadonlySet<string>,
  added: readonly Page[],
  newId: NewId,
): Documents => {
  const last = pagesOf(documents).findLast(({ id }) => ids.has(id));
  return last === undefined
    ? withPages(documents, added, newId)
    : withReplaced(documents, last.id, [last, ...added]);
};

/**
 * The pages moved into the document `to`, before its page `before` or at its
 * end. A drop on one of the pages moved changes nothing.
 */
export const withMoved = (
  documents: Documents,
  ids: ReadonlySet<string>,
  to: string,
  before: string | undefined,
): Documents => {
  if (before !== undefined && ids.has(before)) {
    return documents;
  } else {
    const moved = pagesOf(documents).filter(({ id }) => ids.has(id));
    return tidy(
      documents.map((document) => {
        const left = document.pages.filter(({ id }) => !ids.has(id));
        if (document.id === to) {
          const at = left.findIndex(({ id }) => id === before);
          const place = at === -1 ? left.length : at;
          return {
            ...document,
            pages: [...left.slice(0, place), ...moved, ...left.slice(place)],
          };
        } else {
          return { ...document, pages: left };
        }
      }),
    );
  }
};

/** The pages moved into a document of their own, after the rest. */
export const withNewDocument = (
  documents: Documents,
  ids: ReadonlySet<string>,
  newId: NewId,
): Documents =>
  tidy([
    ...withoutPages(documents, ids),
    {
      id: newId(),
      name: undefined,
      pages: pagesOf(documents).filter(({ id }) => ids.has(id)),
    },
  ]);

/** The document cut in two before `page`. */
export const withSplit = (
  documents: Documents,
  page: string,
  newId: NewId,
): Documents =>
  tidy(
    documents.flatMap((document) => {
      const at = document.pages.findIndex(({ id }) => id === page);
      return at <= 0
        ? [document]
        : [
            { ...document, pages: document.pages.slice(0, at) },
            { id: newId(), name: undefined, pages: document.pages.slice(at) },
          ];
    }),
  );

/** Every document cut after each `count` pages. */
export const withSplitEvery = (
  documents: Documents,
  count: number,
  newId: NewId,
): Documents =>
  documents.flatMap((document) =>
    document.pages.flatMap((_page, index) =>
      index % count === 0
        ? [
            {
              ...(index === 0 ? document : { id: newId(), name: undefined }),
              pages: document.pages.slice(index, index + count),
            },
          ]
        : [],
    ),
  );

/** All pages in the first document. */
export const withJoined = (documents: Documents): Documents => {
  const [first] = documents;
  return first === undefined
    ? documents
    : [{ ...first, pages: pagesOf(documents) }];
};

/** The document `id` added to the end of the one before it. */
export const withJoinedAbove = (
  documents: Documents,
  id: string,
): Documents => {
  const at = documents.findIndex((document) => document.id === id);
  const above = documents[at - 1];
  const joined = documents[at];
  return above === undefined || joined === undefined
    ? documents
    : [
        ...documents.slice(0, at - 1),
        { ...above, pages: [...above.pages, ...joined.pages] },
        ...documents.slice(at + 1),
      ];
};

/**
 * The pages of each document in the other order: those of `ids`, in the
 * places they hold, or all when there are none.
 */
export const withReversed = (
  documents: Documents,
  ids: ReadonlySet<string>,
): Documents =>
  documents.map((document) => {
    const picked = document.pages.filter(
      ({ id }) => ids.size === 0 || ids.has(id),
    );
    const order = picked.toReversed();
    return {
      ...document,
      pages: document.pages.map((page) =>
        picked.includes(page) ? (order.shift() ?? page) : page,
      ),
    };
  });

export const withName = (
  documents: Documents,
  id: string,
  name: string,
): Documents =>
  documents.map((document) =>
    document.id === id
      ? { ...document, name: name.trim() === "" ? undefined : name }
      : document,
  );

export const withoutDocument = (documents: Documents, id: string): Documents =>
  documents.filter((document) => document.id !== id);

/** Every other page of each document, from the first or the second. */
export const everyOther = (documents: Documents, every: Every): string[] =>
  documents.flatMap(({ pages }) =>
    pages
      .filter((_page, index) => index % 2 === (every === Every.Odd ? 0 : 1))
      .map(({ id }) => id),
  );

/** The pages from `from` to `to`, whichever comes first. */
export const pagesBetween = (
  documents: Documents,
  from: string,
  to: string,
): string[] => {
  const ids = pagesOf(documents).map(({ id }) => id);
  const [first = 0, last = 0] = [ids.indexOf(from), ids.indexOf(to)].toSorted(
    (a, b) => a - b,
  );
  return ids.slice(Math.max(0, first), last + 1);
};

const eachPicked = (
  documents: Documents,
  ids: ReadonlySet<string>,
  change: (page: Page) => readonly Page[],
): Documents =>
  tidy(
    documents.map((document) => ({
      ...document,
      pages: document.pages.flatMap((page) =>
        ids.has(page.id) ? change(page) : [page],
      ),
    })),
  );

const tidy = (documents: Documents): Documents =>
  documents.filter(({ pages }) => pages.length > 0);
