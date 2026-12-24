// A files service, storage and folder calls for the tests, over folders held
// in memory.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { RefusedError } from "@domicile-desktop/app-host-client/framed-client";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { FileType, SystemErrorKind } from "@domicile-desktop/sdk/system";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import type { z } from "zod";

import type {
  Failure,
  FilesService,
  Listing,
  Move,
  Trash,
  TrashedItem,
} from "./files-service";
import type { itemSchema } from "./files-wire-schemas";
import type { PreviewFiles } from "./inside";
import { nameOf, parentOf } from "./place";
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

const refuse = () => Promise.reject(new Error("this service changes nothing"));

/** A service over `tree`, whose finds are of names alone. */
export const fakeService = (
  tree: Tree,
  { folders = [], items = [] }: Partial<Trash> = {},
): FilesService => ({
  compress: () => ({ cancel: () => undefined, done: refuse() }),
  delete: refuse,
  extract: () => ({ cancel: () => undefined, done: refuse() }),
  keepThumbnail: () => Promise.resolve(),
  list: (folder) => {
    const held = tree[folder];
    return held === undefined
      ? Promise.reject(new Error(`no folder ${folder}`))
      : Promise.resolve<Listing>({ items: held, unnamed: 0 });
  },
  listTrash: () => Promise.resolve({ folders, items, unnamed: 0 }),
  openers: () => Promise.resolve({ apps: [], known: false }),
  putBack: refuse,
  rename: refuse,
  save: refuse,
  search: (folder, { changed_since_ms, endings, text }, onFound) => {
    onFound(
      Object.entries(tree)
        .filter(([each]) => each === folder || each.startsWith(`${folder}/`))
        .flatMap(([each, items]) =>
          items.map((item) => ({
            item,
            line: undefined,
            path: `${each}/${item.name}`,
          })),
        )
        .filter(
          ({ item: { modified_ms, name } }) =>
            name.includes(text) &&
            (endings.length === 0 ||
              endings.some((ending) => name.endsWith(`.${ending}`))) &&
            (modified_ms ?? 0) >= (changed_since_ms ?? 0),
        ),
    );
    return { cancel: () => undefined, done: Promise.resolve(true) };
  },
  space: () => Promise.resolve({ free: 12e9, total: 32e9 }),
  thumbnail: () => Promise.resolve({ changed: 0, picture: undefined }),
  transfer: () => ({ cancel: () => undefined, done: refuse() }),
  trash: refuse,
});

/** A drive that starts as `tree`, and changes as the service is asked. */
export const fakeDrive = (tree: Tree) => {
  const held = new Map(Object.entries(tree));
  const trashed: TrashedItem[] = [];
  const watchers = new Set<() => void>();
  const inside = (folder: string) => held.get(folder) ?? [];
  const taken = (path: string) =>
    inside(parentOf(path) ?? "/").some(({ name }) => name === nameOf(path));
  /** Takes what is at `path` out of its folder. */
  const taking = (path: string): Item => {
    const folder = parentOf(path) ?? "/";
    const found = inside(folder).find(({ name }) => name === nameOf(path));
    if (found === undefined) {
      throw new Error(`nothing at ${path}`);
    } else {
      held.set(
        folder,
        inside(folder).filter((each) => each !== found),
      );
      return found;
    }
  };
  const putting = (path: string, what: Item) => {
    const folder = parentOf(path) ?? "/";
    held.set(folder, [...inside(folder), { ...what, name: nameOf(path) }]);
  };
  const changed = async <T>(end: T): Promise<T> => {
    // As the drive tells: a little before or after the service does.
    await Promise.resolve();
    for (const watcher of watchers) {
      watcher();
    }
    return end;
  };
  const trash = (path: string): Move => {
    const what = taking(path);
    const to = `/trash/${what.name}`;
    trashed.push({ deleted: undefined, item: what, path: to, was: path });
    return { from: path, to };
  };
  /** Makes `what` beside `from`. */
  const making = (from: string, what: Item) => {
    const to = `${parentOf(from)}/${what.name}`;
    putting(to, what);
    return {
      cancel: () => undefined,
      done: changed({ failed: [], moved: [{ from, to }], replaced: [] }),
    };
  };
  const service: FilesService = {
    ...fakeService(tree),
    compress: ([first], name) => making(first ?? "", item(name)),
    delete: (paths) => {
      for (const path of paths) {
        trashed.splice(
          trashed.findIndex((each) => each.path === path),
          1,
        );
      }
      return changed([]);
    },
    extract: (path) =>
      making(path, item(nameOf(path).replace(".zip", ""), { kind: "folder" })),
    list: (folder) =>
      held.has(folder)
        ? Promise.resolve({ items: inside(folder), unnamed: 0 })
        : Promise.reject(new Error(`no folder ${folder}`)),
    listTrash: () =>
      Promise.resolve({ folders: ["/trash"], items: [...trashed], unnamed: 0 }),
    putBack: (paths) =>
      changed({
        failed: [],
        moved: paths.map((from) => {
          const at = trashed.findIndex(({ path }) => path === from);
          const [found] = trashed.splice(at, 1);
          if (found?.was === undefined) {
            throw new Error(`nothing in the trash at ${from}`);
          } else {
            putting(found.was, found.item);
            return { from, to: found.was };
          }
        }),
      }),
    rename: (path, name) => {
      const to = `${parentOf(path)}/${name}`;
      if (taken(to)) {
        return Promise.reject(
          new RefusedError({
            trouble: "taken",
            type: "refused",
            why: "taken",
          }),
        );
      } else {
        putting(to, taking(path));
        return changed(to);
      }
    },
    save: (into, { name, size }) => {
      const to = `${into}/${name}`;
      putting(to, item(name, { size }));
      return changed(to);
    },
    search: (folder, query, onFound) =>
      fakeService(Object.fromEntries(held)).search(folder, query, onFound),
    transfer: ({ clash, into, paths, type }) => {
      const failed: Failure[] = [];
      const moved: Move[] = [];
      const replaced: Move[] = [];
      for (const from of paths) {
        const to = `${into}/${nameOf(from)}`;
        if (taken(to) && clash.type === "refuse") {
          failed.push({ path: from, trouble: "taken", why: "taken" });
        } else {
          if (taken(to) && clash.type === "replace") {
            replaced.push(trash(to));
          }
          const free = taken(to) ? `${to} (2)` : to;
          const what = taking(from);
          if (type === "copy") {
            putting(from, what);
          }
          putting(free, what);
          moved.push({ from, to: free });
        }
      }
      return {
        cancel: () => undefined,
        done: changed({ failed, moved, replaced }),
      };
    },
    trash: (paths) => changed({ failed: [], moved: paths.map(trash) }),
  };
  const folders = fakeFolders({
    create: (path) => {
      if (taken(path)) {
        return Promise.resolve(
          Err({ kind: SystemErrorKind.AlreadyExists, message: "taken" }),
        );
      } else {
        putting(path, item(nameOf(path), { kind: "folder" }));
        held.set(path, []);
        return changed(Ok("created"));
      }
    },
    watch: (_path, heard) => {
      watchers.add(heard);
      return () => {
        watchers.delete(heard);
      };
    },
  });
  return { folders, service };
};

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

/** The file calls of a preview, over what each path holds, or else `other`. */
export const fakeContents = (
  contents: Record<string, Uint8Array | string>,
  other?: string,
): PreviewFiles => {
  const missing = (path: string): Result<never, SystemError> =>
    Err({ kind: SystemErrorKind.NotFound, message: `no ${path}` });
  const bytesAt = (path: string) => {
    const held = contents[path] ?? other;
    return typeof held === "string" ? new TextEncoder().encode(held) : held;
  };
  return {
    read: (path, { length, offset = 0 } = {}) => {
      const bytes = bytesAt(path);
      return Promise.resolve(
        bytes === undefined
          ? missing(path)
          : Ok(
              bytes.slice(
                offset,
                length === undefined ? undefined : offset + length,
              ),
            ),
      );
    },
    readDir: (path) => Promise.resolve(missing(path)),
    stat: (path) => {
      const bytes = bytesAt(path);
      return Promise.resolve(
        bytes === undefined
          ? missing(path)
          : Ok({
              fileType: FileType.File,
              modifiedMs: undefined,
              realPath: path,
              size: bytes.length,
            }),
      );
    },
  };
};
