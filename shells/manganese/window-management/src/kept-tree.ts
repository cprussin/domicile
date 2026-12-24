import { answerQuery, Query } from "./keyboard/query";
import type { ListedIds } from "./listed-ids";
import type { SavedTree } from "./saved-tree";
import { parseSavedTree } from "./saved-tree";
import type { WindowState } from "./window-state";

// The desk's tree, stored locally: the engine starts again after a crash or
// to apply flags, and a shell reloads, while the windows' apps go on. The new
// page puts each window back where it was (`useKeptTree`).

/** Versioned per the persisted-state rule. */
export const KEPT_TREE_KEY = "desk-tree:v1";

/** The tree kept last, or `undefined` for none or one that can't be read. */
export const keptTree = (): SavedTree | undefined => {
  const stored = globalThis.localStorage?.getItem(KEPT_TREE_KEY);
  return stored === null || stored === undefined
    ? undefined
    : parseSavedTree(stored).match<SavedTree | undefined>({
        Err: () => undefined,
        Ok: (tree) => tree,
      });
};

/** Keeps `state`'s tree. No titles, which say what the user reads. */
export const keepTree = (state: WindowState, listed: ListedIds): void => {
  globalThis.localStorage?.setItem(
    KEPT_TREE_KEY,
    answerQuery(Query.Tree, { ...state, windows: [] }, listed),
  );
};
