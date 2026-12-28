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

/** Why something was not done to a file, if there is more to say. */
export const reasonOf = (trouble: Trouble | undefined): string | undefined => {
  switch (trouble) {
    case "bad_name": {
      return "A name can't have a slash, or be too long. Some drives take fewer characters.";
    }
    case "damaged": {
      return "It's damaged, or packed in a way Files can't read.";
    }
    case "in_use": {
      return "A drive is connected there.";
    }
    case "into_itself": {
      return "A folder can't go inside itself.";
    }
    case "locked": {
      return "It has a password, which Files can't open yet.";
    }
    case "missing": {
      return "It was moved, renamed or deleted.";
    }
    case "no_answer": {
      return "The drive didn't respond. Check that it's still connected.";
    }
    case "no_room": {
      return "The drive is full.";
    }
    case "no_trash": {
      return "Its drive has no trash.";
    }
    case "not_allowed": {
      return "You don't have permission to change it.";
    }
    case "taken": {
      return "Something there has the same name.";
    }
    case "too_big": {
      return "It's too large for the drive.";
    }
    case "canceled":
    case "other":
    case undefined: {
      return undefined;
    }
  }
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
