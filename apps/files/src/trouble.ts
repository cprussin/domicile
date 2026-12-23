// What went wrong with files, in the user's words.

import type { Trouble } from "./files-service";
import { troubleOf } from "./files-service";

/** What to tell the user. */
export type Words = { title: string; hint: string };

/** Why a folder can't be shown. */
export const unreadable = (error: unknown): Words => {
  const trouble = troubleOf(error);
  return (
    (trouble === undefined ? undefined : UNREADABLE[trouble]) ?? {
      hint: "Check that its drive is still connected.",
      title: "This folder can't be shown",
    }
  );
};

const UNREADABLE: Partial<Record<Trouble, Words>> = {
  missing: {
    hint: "It was moved, renamed or deleted.",
    title: "This folder isn't here anymore",
  },
  not_allowed: {
    hint: "It belongs to the system or to someone else.",
    title: "You can't open this folder",
  },
};
