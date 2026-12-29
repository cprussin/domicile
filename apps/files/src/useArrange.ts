import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import type { ToastManager } from "@domicile-desktop/sdk-component-library/Toaster";
import { useEffect, useMemo, useRef, useState } from "react";

import type { Arranged, Arranging, Rename, Undo } from "./arrange";
import { arranger, joined, localTime } from "./arrange";
import type {
  Contents,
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
import { countOf, subjectAt, subjectOf } from "./words";

/** How long a toast stays, longer when it offers Undo. */
const TOAST_MS = 6000;
const UNDO_TOAST_MS = 10_000;

/** How long a move or copy goes on before it shows. */
const PROGRESS_AFTER_MS = 500;

type Options = {
  clock: () => number;
  folders: Pick<Folders, "create">;
  roots: readonly Crumb[];
  /** Hears that arranging begins, and gives what hears where the files are. */
  onArranging: () => OnArranged;
  service: FilesService;
  toasts: ToastManager;
};

/** Hears where the files arranged are now. */
type OnArranged = (paths: readonly string[]) => void;

export type Arrange = {
  /** Makes a zip called `name`. */
  compress: (paths: readonly string[], name: string) => void;
  deleteForever: (paths: readonly string[]) => void;
  extract: (path: string) => void;
  /** Makes one called `name`, or "New folder", and gives its path. */
  newFolder: (folder: string, name?: string) => Promise<string | undefined>;
  putBack: (paths: readonly string[]) => void;
  /** Does the last undone again, or the last few. */
  redo: (times?: number) => void;
  rename: (path: string, name: string) => void;
  /** Renames many, undone as one. */
  renameAll: (renames: readonly Rename[]) => void;
  /** Makes files of `contents`, such as a picture from a web page. */
  save: (contents: readonly Contents[], into: string) => void;
  /** Moves or copies files into a folder: none already there are moved. */
  transfer: (
    type: Transfer["type"],
    paths: readonly string[],
    into: string,
  ) => void;
  trash: (paths: readonly string[]) => void;
  /** Undoes the last begun not yet undone, once it ends, or the last few. */
  undo: (times?: number) => void;
};

/**
 * What the app does to files: each tells how it went, asks what it must, and
 * can be undone but for deleting.
 */
export const useArrange = ({
  clock,
  folders,
  roots,
  onArranging,
  service,
  toasts,
}: Options): { arrange: Arrange; question: Question | undefined } => {
  /** Those not yet answered, the first shown. */
  const [questions, setQuestions] = useState<readonly Question[]>([]);
  // What can be undone is kept with these calls, so they stay when a drive is
  // plugged in.
  const latest = useRef({ onArranging, roots });
  useEffect(() => {
    latest.current = { onArranging, roots };
  }, [onArranging, roots]);
  const arrange = useMemo(
    () =>
      arrangeWith({
        ask: (make) =>
          new Promise((resolve) => {
            const question: Question = make((answer) => {
              setQuestions((all) => all.filter((each) => each !== question));
              resolve(answer);
            });
            setQuestions((all) => [...all, question]);
          }),
        clock,
        folders,
        onArranging: () => latest.current.onArranging(),
        roots: () => latest.current.roots,
        service,
        toasts,
      }),
    [clock, folders, service, toasts],
  );
  return { arrange, question: questions[0] };
};

type With = Omit<Options, "roots"> & {
  ask: <Answer>(
    make: (answer: (answer: Answer) => void) => Question,
  ) => Promise<Answer>;
  roots: () => readonly Crumb[];
};

const arrangeWith = ({
  ask,
  clock,
  folders,
  roots,
  onArranging,
  service,
  toasts,
}: With): Arrange => {
  const arranging = arranger({ clock, folders, service });
  /** What was begun and can be undone, once it ends, the last begun last. */
  const changes: Change[] = [];
  /** What was undone and can be done again, the last last. */
  const redos: (() => Promise<unknown>)[] = [];
  /** The undoing and redoing so far, which the next waits for. */
  let turn = Promise.resolve();
  const inTurn = (times: number, act: () => Promise<unknown>) => {
    for (let time = 0; time < times; time++) {
      turn = turn.then(async () => {
        await act();
      });
    }
    run(turn);
  };
  /** Does something new, after which what was undone stays so. */
  const doing = (act: () => Promise<unknown>) => {
    redos.length = 0;
    run(act());
  };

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

  /** Runs `act`, which has its place among what can be undone from the start. */
  const changing = async <T>(act: (begun: Begun) => Promise<T>): Promise<T> => {
    const { promise, resolve } = Promise.withResolvers<Undoable | undefined>();
    const change: Change = { undoable: promise };
    changes.push(change);
    let undoable: Undoable | undefined;
    try {
      return await act({
        change,
        onArranged: onArranging(),
        onUndoable: (given) => {
          undoable = given;
        },
      });
    } finally {
      if (undoable === undefined) {
        takeOut(change);
      }
      resolve(undoable);
    }
  };

  /** Takes `change` from what can be undone, and gives whether it was there. */
  const takeOut = (change: Change): boolean => {
    const index = changes.indexOf(change);
    if (index !== -1) {
      changes.splice(index, 1);
    }
    return index !== -1;
  };

  const undoing = async (change: Change) => {
    // A second press of its Undo has nothing left to undo.
    const done = takeOut(change) ? await change.undoable : undefined;
    if (done !== undefined) {
      if (done.toast !== undefined) {
        toasts.close(done.toast);
      }
      const onArranged = onArranging();
      const failed = await attempt("undo that", done.undo);
      if (failed !== undefined) {
        if (done.again !== undefined) {
          redos.push(done.again);
        }
        onArranged([]);
        tellFailed("put back", failed);
      }
    }
  };

  /**
   * Tells what was done, with Undo, and what was not. `again` redoes it.
   */
  const tell = (
    what: string,
    { failed, paths, undo }: Arranged,
    did: string | undefined,
    again: Again,
    { change, onArranged, onUndoable }: Begun,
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
                    inTurn(1, () => undoing(change));
                  },
                },
              },
              timeout: UNDO_TOAST_MS,
              title: did,
            });
      onUndoable({ again, toast, undo });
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
    // A file in a folder copied can fail as taken too, where the drive tells
    // no capitals apart: that is no clash to ask about.
    const { clashes = [], failed = [] } = Object.groupBy(
      first.failed,
      ({ path, trouble }) =>
        trouble === "taken" && paths.includes(path) ? "clashes" : "failed",
    );
    const refused = clashes.map(({ path }) => path);
    const came = new Set(first.paths.map(nameOf));
    // Replacing what came with them would lose one of the files moved.
    const { alike = [], taken = [] } = Object.groupBy(refused, (path) =>
      came.has(nameOf(path)) ? "alike" : "taken",
    );
    const answer =
      taken.length === 0
        ? ClashAnswer.Skip
        : await ask<ClashAnswer>((answered) =>
            Question.Clash(
              taken.map(nameOf),
              folderNameOf(into, roots()),
              answered,
            ),
          );
    const second =
      alike.length === 0 || isCanceled(first)
        ? undefined
        : await transferShown({
            clash: { type: "keep_both" },
            into,
            paths: alike,
            type,
          });
    // The question was answered before it was canceled.
    const third =
      answer === ClashAnswer.Skip ||
      (second !== undefined && isCanceled(second))
        ? undefined
        : await transferShown({
            clash:
              answer === ClashAnswer.Replace
                ? { at: localTime(clock()), type: "replace" }
                : { type: "keep_both" },
            into,
            paths: taken,
            type,
          });
    return joined([
      { ...first, failed },
      ...[second, third].filter((done) => done !== undefined),
    ]);
  };

  const deleteForever = async (paths: readonly string[], noTrash: boolean) => {
    const sure = await ask<boolean>((answered) =>
      Question.Delete(paths.map(nameOf), noTrash, answered),
    );
    if (sure) {
      const onArranged = onArranging();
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
    const noTrash = await changing(async (begun) => {
      const done = await attempt(`delete ${subjectAt(paths)}`, () =>
        arranging.trash(paths),
      );
      const { failed = [], noTrash: kept = [] } = Object.groupBy(
        done?.failed ?? [],
        ({ trouble }) => (trouble === "no_trash" ? "noTrash" : "failed"),
      );
      if (done !== undefined) {
        tell(
          "delete",
          { ...done, failed, paths: [] },
          `${subjectAt(paths)} moved to the trash`,
          () => trash(paths),
          begun,
        );
      }
      return kept;
    });
    if (noTrash.length > 0) {
      await deleteForever(
        noTrash.map(({ path }) => path),
        true,
      );
    }
  };

  /** Runs `act`, tells of it, and gives where the files are. */
  const change = (
    what: string,
    subject: string,
    act: () => Promise<Arranged>,
    did: (done: Arranged) => string | undefined,
  ): Promise<readonly string[]> =>
    changing(async (begun) => {
      const done = await attempt(`${what} ${subject}`, act);
      if (done === undefined) {
        return [];
      } else {
        tell(
          what,
          done,
          did(done),
          () => change(what, subject, act, did),
          begun,
        );
        return done.paths;
      }
    });

  /** Makes something new, and tells its name. */
  const make = (
    [what, making]: readonly [string, string],
    paths: readonly string[],
    begin: (onProgress: OnProgress) => Arranging,
  ) => {
    doing(() =>
      change(
        what,
        subjectAt(paths),
        () => shown(`${making} ${subjectAt(paths)}`, begin),
        (done) => `Made ${subjectAt(done.paths)}`,
      ),
    );
  };

  return {
    compress: (paths, name) => {
      make(["compress", "Compressing"], paths, (onProgress) =>
        arranging.compress(paths, name, onProgress),
      );
    },
    deleteForever: (paths) => {
      doing(() => deleteForever(paths, false));
    },
    extract: (path) => {
      make(["extract", "Extracting"], [path], (onProgress) =>
        arranging.extract(path, onProgress),
      );
    },
    newFolder: async (folder, name) => {
      redos.length = 0;
      const [path] = await change(
        "make",
        name ?? "a folder",
        () => arranging.newFolder(folder, name),
        () => undefined,
      );
      return path;
    },
    putBack: (paths) => {
      doing(() =>
        changing(async (begun) => {
          const done = await attempt(`put back ${subjectAt(paths)}`, () =>
            arranging.putBack(paths),
          );
          if (done !== undefined) {
            // Undone, they can have other names in the trash.
            tell(
              "put back",
              done,
              `${countOf(done.paths.length)} put back`,
              undefined,
              begun,
            );
          }
        }),
      );
    },
    redo: (times = 1) => {
      inTurn(Math.min(times, redos.length), async () => {
        await redos.pop()?.();
      });
    },
    rename: (path, name) => {
      doing(() =>
        change(
          "rename",
          nameOf(path),
          () => arranging.rename(path, name),
          () => `Renamed to ${name}`,
        ),
      );
    },
    renameAll: (renames) => {
      doing(() =>
        change(
          "rename",
          subjectAt(renames.map(({ path }) => path)),
          () => arranging.renameAll(renames),
          ({ paths }) => `${countOf(paths.length)} renamed`,
        ),
      );
    },
    save: (contents, into) => {
      doing(() =>
        change(
          "save",
          subjectOf(contents.map(({ name }) => name)),
          () => arranging.save(contents, into),
          ({ paths }) =>
            `${subjectAt(paths)} saved to ${folderNameOf(into, roots())}`,
        ),
      );
    },
    transfer: (type, paths, into) => {
      const going = paths.filter(
        (path) => path !== into && (type === "copy" || parentOf(path) !== into),
      );
      if (going.length > 0) {
        doing(() =>
          change(
            type,
            subjectAt(going),
            () => transferAsking(type, going, into),
            ({ paths }) =>
              // With none there, what they were to replace is in the trash.
              paths.length === 0
                ? "The files to replace moved to the trash"
                : `${subjectAt(paths)} ${type === "move" ? "moved" : "copied"} to ${folderNameOf(into, roots())}`,
          ),
        );
      }
    },
    trash: (paths) => {
      doing(() => trash(paths));
    },
    undo: (times = 1) => {
      inTurn(Math.min(times, changes.length), async () => {
        const last = changes.at(-1);
        if (last !== undefined) {
          await undoing(last);
        }
      });
    },
  };
};

/** What was begun, which gives how to undo it once it ends, if it can be. */
type Change = { undoable: Promise<Undoable | undefined> };

type Undoable = { again: Again; toast: string | undefined; undo: Undo };

/** What a change begun is given. */
type Begun = {
  change: Change;
  onArranged: OnArranged;
  onUndoable: (undoable: Undoable) => void;
};

/** Does something undone again, if it can be. */
type Again = (() => Promise<unknown>) | undefined;

/** Lets `act` go on by itself. What can go wrong in it is told already. */
const run = (act: Promise<unknown>) => {
  act.catch((error: unknown) => {
    // biome-ignore lint/suspicious/noConsole: a bug, which nothing else tells
    console.error("arranging files broke", error);
  });
};

/** Whether the user stopped it. */
const isCanceled = ({ failed }: Arranged) =>
  failed.some(({ trouble }) => trouble === "canceled");
