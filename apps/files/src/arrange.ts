// Moves, copies, renames and trashes files, each with what undoes it.

import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { pathIn } from "@domicile-desktop/sdk-component-library/path-in";

import type {
  Failure,
  FilesService,
  Move,
  Moved,
  OnProgress,
  Transfer,
  Transferring,
} from "./files-service";
import { nameOf, parentOf } from "./place";

/** What was done, and what undoes it, if anything was. */
export type Arranged = {
  failed: readonly Failure[];
  /** Where each item is now. */
  paths: readonly string[];
  undo: Undo | undefined;
};

/** Undoes what was done, and gives what it could not. */
export type Undo = () => Promise<readonly Failure[]>;

/** A move, copy or zip under way. */
export type Arranging = { cancel: () => void; done: Promise<Arranged> };

export type Arranger = {
  /** A zip of `paths` called `name`, beside the first. */
  compress: (
    paths: readonly string[],
    name: string,
    onProgress: OnProgress,
  ) => Arranging;
  /** What is in the zip at `path`, beside it. */
  extract: (path: string, onProgress: OnProgress) => Arranging;
  /** A new folder in `folder`, with a name nothing there has. */
  newFolder: (folder: string) => Promise<Arranged>;
  putBack: (paths: readonly string[]) => Promise<Arranged>;
  rename: (path: string, name: string) => Promise<Arranged>;
  transfer: (transfer: Transfer, onProgress: OnProgress) => Arranging;
  trash: (paths: readonly string[]) => Promise<Arranged>;
};

type Options = {
  /** The time now, in milliseconds since 1970. */
  clock: () => number;
  folders: Pick<Folders, "create">;
  service: Pick<
    FilesService,
    "compress" | "extract" | "putBack" | "rename" | "transfer" | "trash"
  >;
};

export const arranger = ({ clock, folders, service }: Options): Arranger => {
  const trash = (paths: readonly string[]) =>
    service.trash(paths, localTime(clock()));
  const undoTrash = (moved: readonly Move[]) => async () =>
    (await service.putBack(moved.map(({ to }) => to))).failed;

  /** Moves each of `moved` back, then what it `replaced`. */
  const undoMove =
    (moved: readonly Move[], replaced: readonly Move[]) => async () => {
      const failed: Failure[] = [];
      for (const [folder, items] of byFolder(moved)) {
        const back = await service.transfer(
          {
            clash: { type: "refuse" },
            into: folder,
            paths: items.map(({ to }) => to),
            type: "move",
          },
          () => undefined,
        ).done;
        failed.push(...back.failed);
        for (const { from, to } of back.moved) {
          const name = items.find((item) => item.to === from)?.from;
          // One that kept both had a new name.
          if (name !== undefined && nameOf(name) !== nameOf(to)) {
            await service.rename(to, nameOf(name));
          }
        }
      }
      if (replaced.length > 0) {
        failed.push(...(await undoTrash(replaced)()));
      }
      return failed;
    };

  /** What makes something new, which trashing undoes. */
  const making = ({ cancel, done }: Transferring): Arranging => ({
    cancel,
    done: done.then((end) =>
      arranged(
        end,
        (moved) => async () => (await trash(moved.map(({ to }) => to))).failed,
      ),
    ),
  });

  return {
    compress: (paths, name, onProgress) =>
      making(service.compress(paths, name, onProgress)),
    extract: (path, onProgress) => making(service.extract(path, onProgress)),
    newFolder: async (folder) => {
      const path = await createFree(folders, folder);
      return {
        failed: [],
        paths: [path],
        undo: async () => (await trash([path])).failed,
      };
    },
    putBack: async (paths) =>
      arranged(
        await service.putBack(paths),
        (moved) => async () => (await trash(moved.map(({ to }) => to))).failed,
      ),
    rename: async (path, name) => {
      const to = await service.rename(path, name);
      return {
        failed: [],
        paths: [to],
        undo: async () => {
          await service.rename(to, nameOf(path));
          return [];
        },
      };
    },
    transfer: (transfer, onProgress) => {
      const { cancel, done } = service.transfer(transfer, onProgress);
      return {
        cancel,
        done: done.then((end) =>
          arranged(end, (moved) =>
            transfer.type === "move"
              ? undoMove(moved, end.replaced)
              : async () => [
                  ...(await trash(moved.map(({ to }) => to))).failed,
                  ...(end.replaced.length === 0
                    ? []
                    : await undoTrash(end.replaced)()),
                ],
          ),
        ),
      };
    },
    trash: async (paths) => arranged(await trash(paths), undoTrash),
  };
};

const arranged = (
  { failed, moved }: Moved,
  undo: (moved: readonly Move[]) => Undo,
): Arranged => ({
  failed,
  paths: moved.map(({ to }) => to),
  undo: moved.length === 0 ? undefined : undo(moved),
});

/** `moved` by the folder each item was in. */
const byFolder = (
  moved: readonly Move[],
): ReadonlyMap<string, readonly Move[]> =>
  Map.groupBy(moved, ({ from }) => parentOf(from) ?? "/");

/** Creates "New folder" in `folder`, or "New folder (2)" and so on. */
const createFree = async (
  folders: Pick<Folders, "create">,
  folder: string,
  count = 1,
): Promise<string> => {
  const path = pathIn(
    folder,
    count === 1 ? "New folder" : `New folder (${count})`,
  );
  return (await folders.create(path)).match({
    Err: ({ kind, message }) => {
      if (kind === SystemErrorKind.AlreadyExists) {
        return createFree(folders, folder, count + 1);
      } else {
        throw new Error(`cannot create ${path}: ${message}`);
      }
    },
    Ok: () => Promise.resolve(path),
  });
};

/** `time` on the user's clock, as `2026-12-22T21:30:00`. */
export const localTime = (time: number): string => {
  const date = new Date(time);
  const two = (part: number) => String(part).padStart(2, "0");
  return [
    [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())],
    [two(date.getHours()), two(date.getMinutes()), two(date.getSeconds())],
  ]
    .map((parts, index) => parts.join(index === 0 ? "-" : ":"))
    .join("T");
};
