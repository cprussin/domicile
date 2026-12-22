// Saving pages: asks where in Domicile's file dialog, makes the files, and
// tells the user.

import { useRef, useState } from "react";

import type { FileChooser } from "./file-chooser";
import type { PlannedFile } from "./file-names";
import { makingFor, pageToSave } from "./making";
import type { PageMaker, SavedFile } from "./scanner-service";
import { SavedKind } from "./scanner-service";
import type { Clash } from "./scanner-wire-types";
import type { SaveSettings } from "./settings";

type Options = {
  chooser: Pick<FileChooser, "saveAll" | "saveOne">;
  maker: Pick<PageMaker, "save">;
  save: SaveSettings;
  /** The folder saved to last. */
  folder: string | undefined;
  onFolder: (folder: string) => void;
  /** Runs the user's command with the files' paths after it. */
  runAfter: (command: string, paths: readonly string[]) => Promise<void>;
  onSaved: (files: readonly SavedFile[], plan: readonly PlannedFile[]) => void;
  fail: (error: unknown, doing: string) => void;
};

/** Files that are there already, for the user to say what to do. */
export type Taken = {
  paths: readonly string[];
  replace: () => void;
  /** Saves beside them, under names with a number. */
  keepBoth: () => void;
  cancel: () => void;
};

export type Saving = {
  /** Whether files are being made. */
  busy: boolean;
  start: (plan: readonly PlannedFile[]) => void;
  taken: Taken | undefined;
};

export const useSaving = ({
  chooser,
  fail,
  folder,
  maker,
  onFolder,
  onSaved,
  runAfter,
  save,
}: Options): Saving => {
  const [busy, setBusy] = useState(false);
  const [taken, setTaken] = useState<Taken>();
  // Kept here too, so a second press before React renders asks once.
  const asking = useRef(false);

  const choose = async (
    plan: readonly PlannedFile[],
  ): Promise<readonly string[] | undefined> => {
    const [first] = plan;
    if (first !== undefined && plan.length === 1) {
      const path = await chooser.saveOne({ folder, name: first.name });
      return path === undefined ? undefined : [path];
    } else {
      return chooser.saveAll({ folder, names: plan.map(({ name }) => name) });
    }
  };

  const make = async (
    plan: readonly PlannedFile[],
    paths: readonly string[],
    clash: Clash,
  ): Promise<void> => {
    setBusy(true);
    try {
      const saved = await maker.save(
        paths.map((path, index) => ({
          pages: plan[index]?.pages.map(pageToSave) ?? [],
          path,
        })),
        makingFor(save),
        clash,
      );
      switch (saved.kind) {
        case SavedKind.NameTaken: {
          const again = (how: Clash) => () => {
            setTaken(undefined);
            make(plan, paths, how).catch(failed);
          };
          setTaken({
            cancel: () => {
              setTaken(undefined);
            },
            keepBoth: again("number"),
            paths: saved.paths,
            replace: again("replace"),
          });
          break;
        }
        case SavedKind.Saved: {
          onSaved(saved.files, plan);
          const command = save.runAfter.trim();
          if (command !== "") {
            await runAfter(
              command,
              saved.files.map(({ path }) => path),
            ).catch((error: unknown) => {
              fail(error, "The files are saved, but the command failed");
            });
          }
          break;
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const failed = (error: unknown) => {
    fail(error, "Can't save");
  };

  const start = async (plan: readonly PlannedFile[]) => {
    if (!asking.current && plan.length > 0) {
      asking.current = true;
      try {
        const paths = await choose(plan);
        const [first] = paths ?? [];
        if (paths !== undefined && first !== undefined) {
          onFolder(folderOf(first));
          // The dialog for one file has asked about replacing it.
          await make(plan, paths, plan.length === 1 ? "replace" : save.clash);
        }
      } finally {
        asking.current = false;
      }
    }
  };

  return {
    busy,
    start: (plan) => {
      start(plan).catch(failed);
    },
    taken,
  };
};

export const folderOf = (path: string): string =>
  path.slice(0, Math.max(1, path.lastIndexOf("/")));

export const nameOf = (path: string): string =>
  path.slice(path.lastIndexOf("/") + 1);
