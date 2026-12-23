// A files service, storage and folder calls for the tests, over folders held
// in memory.

import { Ok } from "@cprussin/option-result";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import type { z } from "zod";

import type { FilesService, Listing, Trash } from "./files-service";
import type { itemSchema } from "./files-wire-schemas";
import type { Storage } from "./store";

type Item = z.output<typeof itemSchema>;

/** A file called `name`, but for what `more` says. */
export const item = (name: string, more: Partial<Item> = {}): Item => ({
  kind: "file",
  link: false,
  modified_ms: 0,
  name,
  size: 0,
  ...more,
});

/** What each folder holds, by its path. */
export type Tree = Record<string, readonly Item[]>;

/** A service over `tree`, which searches a folder and none in it. */
export const fakeService = (
  tree: Tree,
  { folders = [], items = [] }: Partial<Trash> = {},
): FilesService => ({
  list: (folder) => {
    const held = tree[folder];
    return held === undefined
      ? Promise.reject(new Error(`no folder ${folder}`))
      : Promise.resolve<Listing>({ items: held, unnamed: 0 });
  },
  listTrash: () => Promise.resolve({ folders, items, unnamed: 0 }),
  search: (folder, { changed_since_ms, text }, onFound) => {
    onFound(
      (tree[folder] ?? [])
        .filter(
          (each) =>
            each.name.includes(text) &&
            (each.modified_ms ?? 0) >= (changed_since_ms ?? 0),
        )
        .map((each) => ({
          item: each,
          line: undefined,
          path: `${folder}/${each.name}`,
        })),
    );
    return { cancel: () => undefined, done: Promise.resolve(true) };
  },
});

export const fakeStorage = (): Storage => {
  const kept = new Map<string, string>();
  return {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => {
      kept.set(key, value);
    },
  };
};

/** Folder calls that find no user folders and hear nothing. */
export const fakeFolders = (over: Partial<Folders> = {}): Folders => ({
  create: () => Promise.resolve(Ok("created")),
  list: () => Promise.resolve([]),
  userFolders: () => Promise.resolve([]),
  watch: () => () => undefined,
  ...over,
});
