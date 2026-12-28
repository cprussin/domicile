// The files last cut or copied, for every window of the app. The clipboard
// holds their paths as text, which tells whether something else was copied
// since.

import type { Carried } from "./drag";
import { carriedSchema } from "./drag";
import type { Storage } from "./store";

const KEY = "clip";

export type Clip = {
  /** The files to paste, if any. */
  read: () => Carried | undefined;
  write: (carried: Carried | undefined) => void;
};

export const clipIn = (storage: Storage): Clip => ({
  read: () => {
    const text = storage.getItem(KEY);
    return text === null
      ? undefined
      : (carriedSchema.nullable().parse(JSON.parse(text)) ?? undefined);
  },
  write: (carried) => {
    storage.setItem(KEY, JSON.stringify(carried ?? null));
  },
});

/** What the clipboard holds for `carried`. */
export const clipText = ({ paths }: Carried): string => paths.join("\n");
