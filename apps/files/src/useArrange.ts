import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import type { ToastManager } from "@domicile-desktop/sdk-component-library/Toaster";
import { useMemo, useState } from "react";

import type { Arranged, Arranging, Undo } from "./arrange";
import { arranger, localTime } from "./arrange";
import type {
  Failure,
  FilesService,
  OnProgress,
  Transfer,
} from "./files-service";
import { troubleOf } from "./files-service";
import type { Crumb } from "./place";
import { folderNameOf, nameOf, parentOf } from "./place";
import { ClashAnswer, Question } from "./question";
import { reasonOf } from "./trouble";
import { countOf, subjectAt } from "./words";

/** How long a toast stays, longer when it offers Undo. */
const TOAST_MS = 6000;
const UNDO_TOAST_MS = 10_000;

/** How long a move or copy goes on before it shows. */
const PROGRESS_AFTER_MS = 500;

type Options = {
  clock: () => number;
  folders: Pick<Folders, "create">;
  roots: readonly Crumb[];
  /** Hears where the files arranged are now. */
  onArranged: (paths: readonly string[]) => void;
  service: FilesService;
  toasts: ToastManager;
};

export type Arrange = {
  /** Makes a zip called `name`. */
  compress: (paths: readonly string[], name: string) => void;
  deleteForever: (paths: readonly string[]) => void;
  extract: (path: string) => void;
  newFolder: (folder: string) => Promise<string | undefined>;
  putBack: (paths: readonly string[]) => void;
  rename: (path: string, name: string) => void;
  /** Moves or copies files into a folder: none already there are moved. */
  transfer: (
    type: Transfer["type"],
    paths: readonly string[],
    into: string,
  ) => void;
  trash: (paths: readonly string[]) => void;
  /** Undoes the last of these not yet undone. */
  undo: () => void;
};

/**
 * What the app does to files: each tells how it went, asks what it must, and
 * can be undone but for deleting.
 */
export const useArrange = ({
  clock,
  folders,
  roots,
  onArranged,
  service,
  toasts,
}: Options): { arrange: Arrange; question: Question | undefined } => {
  const [question, setQuestion] = useState<Question | undefined>(undefined);
  const arrange = useMemo(
    () =>
      arrangeWith({
        ask: (make) =>
          new Promise((resolve) => {
            setQuestion(
              make((answer) => {
                setQuestion(undefined);
                resolve(answer);
              }),
            );
          }),
        clock,
        folders,
        onArranged,
        roots,
        service,
        toasts,
      }),
    [clock, folders, roots, onArranged, service, toasts],
  );
  return { arrange, question };
};

type With = Options & {
  ask: <Answer>(
    make: (answer: (answer: Answer) => void) => Question,
  ) => Promise<Answer>;
};

const arrangeWith = ({
  ask,
  clock,
  folders,
  roots,
  onArranged,
  service,
  toasts,
}: With): Arrange => {
  const arranging = arranger({ clock, folders, service });
  /** What can be undone, the last last, each with its toast. */
  const undos: { toast: string | undefined; undo: Undo }[] = [];

  const failedToast = (title: string, reason: string | undefined) => {
    toasts.add({
      ...(reason === undefined ? {} : { description: reason }),
      timeout: TOAST_MS,
      title,
      type: "danger",
    });
  };

  /** Tells of `failed`, but what the user canceled. */
  const tellFailed = (what: string, failed: readonly Failure[]) => {
    const [first, ...others] = failed.filter(
      ({ trouble }) => trouble !== "canceled",
    );
    if (first !== undefined) {
      for (const { path, why } of failed) {
        // biome-ignore lint/suspicious/noConsole: the toast leaves out which and why
        console.error(`cannot ${what} ${path}`, why);
      }
      failedToast(
        `Couldn't ${what} ${subjectAt([first, ...others].map(({ path }) => path))}`,
        reasonOf(first.trouble),
      );
    }
  };

  /** Runs `act`, telling when it could not do `what`. */
  const attempt = async <T>(
    what: string,
    act: () => Promise<T>,
  ): Promise<T | undefined> => {
    try {
      return await act();
    } catch (error) {
      const trouble = troubleOf(error);
      if (trouble !== "canceled") {
        // biome-ignore lint/suspicious/noConsole: the toast leaves out the cause
        console.error(`cannot ${what}`, error);
        failedToast(`Couldn't ${what}`, reasonOf(trouble));
      }
      return undefined;
    }
  };

  const undoing = async (undo: Undo) => {
    const [done] = undos.splice(
      undos.findIndex((each) => each.undo === undo),
      1,
    );
    if (done?.toast !== undefined) {
      toasts.close(done.toast);
    }
    const failed = await attempt("undo that", undo);
    if (failed !== undefined) {
      onArranged([]);
      tellFailed("put back", failed);
    }
  };

  /** Tells what was done, with Undo, and what was not. */
  const tell = (
    what: string,
    { failed, paths, undo }: Arranged,
    did: string | undefined,
  ) => {
    if (undo !== undefined) {
      const toast =
        did === undefined
          ? undefined
          : toasts.add({
              data: {
                action: {
                  label: "Undo",
                  onClick: () => {
                    run(undoing(undo));
                  },
                },
              },
              timeout: UNDO_TOAST_MS,
              title: did,
            });
      undos.push({ toast, undo });
      onArranged(paths);
    }
    tellFailed(what, failed);
  };

  /** Does what `begin` begins, showing how far it is once it takes a while. */
  const shown = async (
    title: string,
    begin: (onProgress: OnProgress) => Arranging,
  ): Promise<Arranged> => {
    let part = 0;
    let toast: string | undefined;
    const progress = () => ({ description: `${Math.floor(part * 100)}%` });
    const { cancel, done } = begin((copied, total) => {
      part = total === 0 ? 0 : copied / total;
      if (toast !== undefined) {
        toasts.update(toast, progress());
      }
    });
    const timer = setTimeout(() => {
      toast = toasts.add({
        ...progress(),
        data: { action: { label: "Cancel", onClick: cancel } },
        timeout: 0,
        title,
      });
    }, PROGRESS_AFTER_MS);
    try {
      return await done;
    } finally {
      clearTimeout(timer);
      if (toast !== undefined) {
        toasts.close(toast);
      }
    }
  };

  const transferShown = (transfer: Transfer): Promise<Arranged> =>
    shown(
      `${transfer.type === "move" ? "Moving" : "Copying"} ${subjectAt(transfer.paths)}`,
      (onProgress) => arranging.transfer(transfer, onProgress),
    );

  /** Moves or copies, then asks what to do with those whose names are taken. */
  const transferAsking = async (
    type: Transfer["type"],
    paths: readonly string[],
    into: string,
  ): Promise<Arranged> => {
    const first = await transferShown({
      // A copy next to the file itself keeps both without a question.
      clash: {
        type: paths.every((path) => parentOf(path) === into)
          ? "keep_both"
          : "refuse",
      },
      into,
      paths,
      type,
    });
    const taken = first.failed
      .filter(({ trouble }) => trouble === "taken")
      .map(({ path }) => path);
    const answer =
      taken.length === 0
        ? ClashAnswer.Skip
        : await ask<ClashAnswer>((answered) =>
            Question.Clash(
              taken.map(nameOf),
              folderNameOf(into, roots),
              answered,
            ),
          );
    return joined(
      {
        ...first,
        failed: first.failed.filter(({ trouble }) => trouble !== "taken"),
      },
      answer === ClashAnswer.Skip
        ? NOTHING_DONE
        : await transferShown({
            clash:
              answer === ClashAnswer.Replace
                ? { at: localTime(clock()), type: "replace" }
                : { type: "keep_both" },
            into,
            paths: taken,
            type,
          }),
    );
  };

  const deleteForever = async (paths: readonly string[], noTrash: boolean) => {
    const sure = await ask<boolean>((answered) =>
      Question.Delete(paths.map(nameOf), noTrash, answered),
    );
    if (sure) {
      const failed = await attempt(`delete ${subjectAt(paths)}`, () =>
        service.delete(paths),
      );
      if (failed !== undefined) {
        onArranged([]);
        tellFailed("delete", failed);
      }
    }
  };

  const trash = async (paths: readonly string[]) => {
    const done = await attempt(`delete ${subjectAt(paths)}`, () =>
      arranging.trash(paths),
    );
    if (done !== undefined) {
      const noTrash = done.failed.filter(
        ({ trouble }) => trouble === "no_trash",
      );
      const failed = done.failed.filter(
        ({ trouble }) => trouble !== "no_trash",
      );
      tell(
        "delete",
        { ...done, failed },
        `${subjectAt(paths)} moved to the trash`,
      );
      if (noTrash.length > 0) {
        await deleteForever(
          noTrash.map(({ path }) => path),
          true,
        );
      }
    }
  };

  /** Makes something new, and tells its name. */
  const make = (
    [what, making]: readonly [string, string],
    paths: readonly string[],
    begin: (onProgress: OnProgress) => Arranging,
  ) => {
    run(
      attempt(`${what} ${subjectAt(paths)}`, () =>
        shown(`${making} ${subjectAt(paths)}`, begin),
      ).then((done) => {
        if (done !== undefined) {
          tell(what, done, `Made ${subjectAt(done.paths)}`);
        }
      }),
    );
  };

  return {
    compress: (paths, name) => {
      make(["compress", "Compressing"], paths, (onProgress) =>
        arranging.compress(paths, name, onProgress),
      );
    },
    deleteForever: (paths) => {
      run(deleteForever(paths, false));
    },
    extract: (path) => {
      make(["extract", "Extracting"], [path], (onProgress) =>
        arranging.extract(path, onProgress),
      );
    },
    newFolder: async (folder) => {
      const made = await attempt("make a folder", () =>
        arranging.newFolder(folder),
      );
      if (made === undefined) {
        return undefined;
      } else {
        tell("make", made, undefined);
        return made.paths[0];
      }
    },
    putBack: (paths) => {
      run(
        attempt(`put back ${subjectAt(paths)}`, () =>
          arranging.putBack(paths),
        ).then((done) => {
          if (done !== undefined) {
            tell("put back", done, `${countOf(done.paths.length)} put back`);
          }
        }),
      );
    },
    rename: (path, name) => {
      run(
        attempt(`rename ${nameOf(path)}`, () =>
          arranging.rename(path, name),
        ).then((done) => {
          if (done !== undefined) {
            tell("rename", done, `Renamed to ${name}`);
          }
        }),
      );
    },
    transfer: (type, paths, into) => {
      const going = paths.filter(
        (path) => path !== into && (type === "copy" || parentOf(path) !== into),
      );
      if (going.length > 0) {
        run(
          attempt(`${type} ${subjectAt(going)}`, () =>
            transferAsking(type, going, into),
          ).then((done) => {
            if (done !== undefined) {
              tell(
                type,
                done,
                `${subjectAt(done.paths)} ${type === "move" ? "moved" : "copied"} to ${folderNameOf(into, roots)}`,
              );
            }
          }),
        );
      }
    },
    trash: (paths) => {
      run(trash(paths));
    },
    undo: () => {
      const last = undos.at(-1);
      if (last !== undefined) {
        run(undoing(last.undo));
      }
    },
  };
};

const NOTHING_DONE: Arranged = { failed: [], paths: [], undo: undefined };

/** Both as one, undone last first. */
const joined = (first: Arranged, second: Arranged): Arranged => {
  const undos = [second.undo, first.undo].filter((undo) => undo !== undefined);
  return {
    failed: [...first.failed, ...second.failed],
    paths: [...first.paths, ...second.paths],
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

/** Lets `act` go on by itself. What can go wrong in it is told already. */
const run = (act: Promise<unknown>) => {
  act.catch((error: unknown) => {
    // biome-ignore lint/suspicious/noConsole: a bug, which nothing else tells
    console.error("arranging files broke", error);
  });
};
