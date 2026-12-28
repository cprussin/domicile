// Moves, copies, renames and trashes files, each with what undoes it.

import { RefusedError } from "@domicile-desktop/app-host-client/framed-client";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { pathIn } from "@domicile-desktop/sdk-component-library/path-in";

import type {
  Contents,
  Failure,
  FilesService,
  Move,
  Moved,
  OnProgress,
  Transfer,
  Transferred,
  Transferring,
  Trouble,
} from "./files-service";
import { troubleOf } from "./files-service";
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
  /** A new folder in `folder`, with a name nothing there has unless given. */
  newFolder: (folder: string, name?: string) => Promise<Arranged>;
  putBack: (paths: readonly string[]) => Promise<Arranged>;
  rename: (path: string, name: string) => Promise<Arranged>;
  /** Gives each a new name, and tells of those it could not. */
  renameAll: (renames: readonly Rename[]) => Promise<Arranged>;
  /** Makes files of `contents` in the folder `into`. */
  save: (contents: readonly Contents[], into: string) => Promise<Arranged>;
  transfer: (transfer: Transfer, onProgress: OnProgress) => Arranging;
  trash: (paths: readonly string[]) => Promise<Arranged>;
};

/** An item to give the name `name`. */
export type Rename = { name: string; path: string };

type Options = {
  /** The time now, in milliseconds since 1970. */
  clock: () => number;
  folders: Pick<Folders, "create">;
  service: Pick<
    FilesService,
    | "compress"
    | "extract"
    | "putBack"
    | "rename"
    | "save"
    | "transfer"
    | "trash"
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
      // The rest first, as one of them can have had another's new name.
      const batches = [
        ...batchesOf(
          moved.filter((item) => !isRenamed(item)),
          "refuse",
        ),
        ...batchesOf(moved.filter(isRenamed), "keep_both"),
      ];
      for (const { clash, folder, items } of batches) {
        const back = await service.transfer(
          {
            clash: { type: clash },
            into: folder,
            paths: items.map(({ to }) => to),
            type: "move",
          },
          () => undefined,
        ).done;
        failed.push(...back.failed);
        for (const { from, to } of back.moved) {
          const name = items.find((item) => item.to === from)?.from;
          if (name !== undefined && nameOf(name) !== nameOf(to)) {
            const named = await rename(to, nameOf(name)).catch(failedAt(to));
            failed.push(...named.failed);
          }
        }
      }
      if (replaced.length > 0) {
        failed.push(...(await undoTrash(replaced)()));
      }
      return failed;
    };

  /**
   * What came of a move. One in both `failed` and `moved` was copied, but its
   * original could not all be deleted. Undo leaves that copy where it is, as
   * nothing else may still be whole.
   */
  const movedAway = (end: Transferred): Arranged => {
    const failed = new Set(end.failed.map(({ path }) => path));
    const gone = end.moved.filter(({ from }) => !failed.has(from));
    const kept = new Set(
      end.moved.filter(({ from }) => failed.has(from)).map(({ to }) => to),
    );
    const replaced = end.replaced.filter(({ from }) => !kept.has(from));
    return {
      ...arranged({ ...end, moved: gone, replaced }, (moved) =>
        undoMove(moved, replaced),
      ),
      paths: end.moved.map(({ to }) => to),
    };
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

  const rename = async (path: string, name: string): Promise<Arranged> => {
    const to = await service.rename(path, name);
    return {
      failed: [],
      paths: [to],
      undo: () =>
        service.rename(to, nameOf(path)).then(
          () => [],
          (error: unknown) => failedAt(to)(error).failed,
        ),
    };
  };

  return {
    compress: (paths, name, onProgress) =>
      making(service.compress(paths, name, onProgress)),
    extract: (path, onProgress) => making(service.extract(path, onProgress)),
    newFolder: async (folder, name) => {
      const path =
        name === undefined
          ? await createFree(folders, folder)
          : await create(folders, pathIn(folder, name));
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
    rename,
    renameAll: async (renames) => {
      const done: Arranged[] = [];
      for (const { name, path } of outOfTheWay(renames)) {
        done.push(await rename(path, name).catch(failedAt(path)));
      }
      return joined(done);
    },
    save: async (contents, into) => {
      const done: Arranged[] = [];
      for (const each of contents) {
        done.push(
          await service.save(into, each).then(
            (path) => ({
              failed: [],
              paths: [path],
              undo: async () => (await trash([path])).failed,
            }),
            failedAt(pathIn(into, each.name)),
          ),
        );
      }
      return joined(done);
    },
    transfer: (transfer, onProgress) => {
      const { cancel, done } = service.transfer(transfer, onProgress);
      return {
        cancel,
        done: done.then((end) =>
          transfer.type === "move"
            ? movedAway(end)
            : arranged(end, (moved) => async () => [
                ...(moved.length === 0
                  ? []
                  : (await trash(moved.map(({ to }) => to))).failed),
                ...(end.replaced.length === 0
                  ? []
                  : await undoTrash(end.replaced)()),
              ]),
        ),
      };
    },
    trash: async (paths) => arranged(await trash(paths), undoTrash),
  };
};

const arranged = (
  { failed, moved, replaced = [] }: Moved & Partial<Transferred>,
  undo: (moved: readonly Move[]) => Undo,
): Arranged => ({
  failed,
  paths: moved.map(({ to }) => to),
  undo: moved.length === 0 && replaced.length === 0 ? undefined : undo(moved),
});

/** What came of not doing something to the item at `path`. */
const failedAt =
  (path: string) =>
  (error: unknown): Arranged => ({
    failed: [
      { path, trouble: troubleOf(error) ?? "other", why: String(error) },
    ],
    paths: [],
    undo: undefined,
  });

/** All of `parts` as one, undone last first. */
export const joined = (parts: readonly Arranged[]): Arranged => {
  const undos = parts
    .flatMap(({ undo }) => (undo === undefined ? [] : [undo]))
    .toReversed();
  return {
    failed: parts.flatMap(({ failed }) => failed),
    paths: parts.flatMap(({ paths }) => paths),
    undo:
      undos.length === 0
        ? undefined
        : async () => {
            const failed: Failure[] = [];
            for (const undo of undos) {
              failed.push(...(await undo()));
            }
            return failed;
          },
  };
};

/**
 * `renames` with each after the one that has its new name now, as in a run of
 * numbers that all go up by one.
 */
const outOfTheWay = (renames: readonly Rename[]): readonly Rename[] => {
  const left = new Map(renames.map((rename) => [rename.path, rename]));
  const inOrder: Rename[] = [];
  for (const rename of renames) {
    const waiting: Rename[] = [];
    let next: Rename | undefined = left.get(rename.path);
    while (next !== undefined) {
      left.delete(next.path);
      waiting.push(next);
      next = left.get(pathIn(parentOf(next.path) ?? "/", next.name));
    }
    inOrder.push(...waiting.toReversed());
  }
  return inOrder;
};

/** Whether `move` gave its item a new name, as one that kept both has. */
const isRenamed = ({ from, to }: Move): boolean => nameOf(from) !== nameOf(to);

/** `moved` by the folder each item was in, to move back there. */
const batchesOf = (moved: readonly Move[], clash: "keep_both" | "refuse") =>
  [...Map.groupBy(moved, ({ from }) => parentOf(from) ?? "/")].map(
    ([folder, items]) => ({ clash, folder, items }),
  );

const create = async (
  folders: Pick<Folders, "create">,
  path: string,
): Promise<string> =>
  (await folders.create(path)).match({
    Err: (error) => {
      throw notCreated(error);
    },
    Ok: () => path,
  });

/** Why a folder was not created, as the files service would say it. */
const notCreated = ({ kind, message }: SystemError) =>
  new RefusedError({
    trouble: CREATE_TROUBLES.get(kind) ?? "other",
    type: "refused",
    why: message,
  });

const CREATE_TROUBLES: ReadonlyMap<SystemErrorKind, Trouble> = new Map([
  [SystemErrorKind.AlreadyExists, "taken"],
  [SystemErrorKind.NotFound, "missing"],
  [SystemErrorKind.PermissionDenied, "not_allowed"],
]);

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
    Err: (error) => {
      if (error.kind === SystemErrorKind.AlreadyExists) {
        return createFree(folders, folder, count + 1);
      } else {
        throw notCreated(error);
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
