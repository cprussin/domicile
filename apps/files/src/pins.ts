// The folders pinned to the sidebar, kept between windows in `localStorage`.

import { z } from "zod";

import type { Storage } from "./store";

const KEY = "pins";

const pinsSchema = z.array(z.string());

/** The paths pinned, in the order they show. */
export type Pins = {
  read: () => readonly string[];
  write: (paths: readonly string[]) => void;
};

export const pinsIn = (storage: Storage): Pins => ({
  read: () => {
    const text = storage.getItem(KEY);
    if (text === null) {
      return [];
    } else {
      try {
        return pinsSchema.parse(JSON.parse(text));
      } catch (error) {
        // biome-ignore lint/suspicious/noConsole: the app starts afresh; say why
        console.error("cannot read the pinned folders", error);
        return [];
      }
    }
  },
  write: (paths) => {
    storage.setItem(KEY, JSON.stringify(paths));
  },
});

/** `paths` with `path` moved to where `target` is. */
export const movedTo = (
  paths: readonly string[],
  path: string,
  target: string,
): readonly string[] => {
  const to = paths.indexOf(target);
  return paths.includes(path) && to !== -1
    ? paths.filter((each) => each !== path).toSpliced(to, 0, path)
    : paths;
};
