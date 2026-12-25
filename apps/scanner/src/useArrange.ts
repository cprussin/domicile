// The pages scanned, as the user arranges them: the documents they are in,
// what can be undone, which are picked and which are saved.

import { useCallback, useMemo, useReducer } from "react";

import type { Documents, NewId, Page } from "./documents";
import { pagesBetween, pagesOf, withPages } from "./documents";
import type { History } from "./history";
import { done, newHistory, redone, undone } from "./history";
import type { ScannedPage } from "./scan-job";

export type Arrange = {
  documents: Documents;
  /** Changes the documents, as one step to undo. */
  change: (change: (documents: Documents, newId: NewId) => Documents) => void;
  undo: (() => void) | undefined;
  redo: (() => void) | undefined;

  picked: ReadonlySet<string>;
  pick: (ids: Iterable<string>) => void;
  /** Adds a page to those picked, or takes it away. */
  togglePicked: (id: string) => void;
  /** Picks every page from the last one picked alone to this one. */
  pickTo: (id: string) => void;

  /** Whether every page of the document `id` is in a file as it stands. */
  isSaved: (id: string) => boolean;
  /** Marks the pages of each file as saved. */
  markSaved: (files: readonly { pages: readonly Page[] }[]) => void;

  addPage: (page: ScannedPage) => void;
  /** Holds pages still to be added, in place of the last held. */
  hold: (pages: readonly ScannedPage[]) => void;
  /** The documents not saved, as they would be with the pages held. */
  unsaved: Documents;
  /** Lets every page go, and gives the files they were in. */
  clear: () => string[];
};

type State = {
  /**
   * The files of every page there has been. Undoing brings pages back, so
   * they stay until the user clears all.
   */
  files: ReadonlySet<string>;
  history: History<Documents>;
  picked: ReadonlySet<string>;
  /** Where a pick with Shift starts. */
  from: string | undefined;
  /** The pages still to be added. */
  held: readonly Page[];
  /** What each file saved holds. */
  saved: ReadonlySet<string>;
};

export const useArrange = (kept: Documents = []): Arrange => {
  const [state, update] = useReducer(
    (now: State, step: (now: State) => State) => step(now),
    {
      files: new Set(pagesOf(kept).map(({ path }) => path)),
      from: undefined,
      held: [],
      history: newHistory(kept),
      picked: NONE,
      saved: NONE,
    },
  );
  const {
    files,
    held,
    history: { future, now: documents, past },
    picked,
    saved,
  } = state;

  const change = useCallback<Arrange["change"]>((make) => {
    update((now) =>
      withHistory(now, done(now.history, make(now.history.now, newId))),
    );
  }, []);

  const addPage = useCallback(
    (page: ScannedPage) => {
      const added = { ...page, id: newId() };
      change((all) => withPages(all, [added], newId));
    },
    [change],
  );

  const hold = useCallback((pages: readonly ScannedPage[]) => {
    const next = pages.map((page) => ({ ...page, id: newId() }));
    update((now) => ({ ...now, held: next }));
  }, []);

  const pick = useCallback((ids: Iterable<string>) => {
    const next = new Set(ids);
    update((now) => ({
      ...now,
      from: next.size === 1 ? [...next][0] : now.from,
      picked: next,
    }));
  }, []);

  return {
    addPage,
    change,
    clear: () => {
      update(() => ({
        files: NONE,
        from: undefined,
        held: [],
        history: newHistory<Documents>([]),
        picked: NONE,
        saved: NONE,
      }));
      return [...files];
    },
    documents,
    hold,
    isSaved: useMemo(() => {
      const savedIds = new Set(
        documents.filter(({ pages }) => isIn(saved, pages)).map(({ id }) => id),
      );
      return (id) => savedIds.has(id);
    }, [documents, saved]),
    markSaved: (files) => {
      update((now) => ({
        ...now,
        saved: new Set([
          ...now.saved,
          ...files.map(({ pages }) => markOf(pages)),
        ]),
      }));
    },
    pick,
    picked,
    pickTo: (id) => {
      update((now) => ({
        ...now,
        picked: new Set(pagesBetween(now.history.now, now.from ?? id, id)),
      }));
    },
    redo:
      future.length === 0
        ? undefined
        : () => {
            update((now) => withHistory(now, redone(now.history)));
          },
    togglePicked: (id) => {
      update((now) => ({
        ...now,
        from: id,
        picked: now.picked.has(id)
          ? new Set([...now.picked].filter((other) => other !== id))
          : new Set([...now.picked, id]),
      }));
    },
    undo:
      past.length === 0
        ? undefined
        : () => {
            update((now) => withHistory(now, undone(now.history)));
          },
    unsaved: useMemo(
      () =>
        withPages(documents, held, newId).filter(
          ({ pages }) => !isIn(saved, pages),
        ),
      [documents, held, saved],
    ),
  };
};

const NONE: ReadonlySet<string> = new Set();

const newId: NewId = () => crypto.randomUUID();

/** `state` at another point, with only pages that are there picked. */
const withHistory = (state: State, history: History<Documents>): State => {
  const pages = pagesOf(history.now);
  const there = new Set(pages.map(({ id }) => id));
  return {
    ...state,
    files: new Set([...state.files, ...pages.map(({ path }) => path)]),
    history,
    picked: new Set([...state.picked].filter((id) => there.has(id))),
  };
};

/** Whether `pages` are in the files `saved`, in one or each in its own. */
const isIn = (saved: ReadonlySet<string>, pages: readonly Page[]): boolean =>
  saved.has(markOf(pages)) || pages.every((page) => saved.has(markOf([page])));

/** What a file of `pages` holds, whichever document they came from. */
const markOf = (pages: readonly Page[]): string =>
  JSON.stringify(pages.map(({ path, turned }) => [path, turned]));
