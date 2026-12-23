// How files are shown, kept between windows in `localStorage`.

import { z } from "zod";

import { Sort } from "./entry";

/** The part of `localStorage` used. */
export type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

export enum View {
  Grid,
  List,
}

const KEY = "look";

const lookSchema = z.object({
  /** Whether hidden items show. */
  hidden: z.boolean(),
  /** Whether the pick's preview shows beside the files. */
  preview: z.boolean(),
  sort: z.enum(Sort),
  view: z.enum(View),
});

export type Look = z.output<typeof lookSchema>;

export const DEFAULT_LOOK: Look = {
  hidden: false,
  preview: true,
  sort: Sort.Name,
  view: View.Grid,
};

export type Store = { read: () => Look; write: (look: Look) => void };

export const storeIn = (storage: Storage): Store => ({
  read: () => {
    const text = storage.getItem(KEY);
    if (text === null) {
      return DEFAULT_LOOK;
    } else {
      try {
        return lookSchema.parse(JSON.parse(text));
      } catch (error) {
        // biome-ignore lint/suspicious/noConsole: the app starts afresh; say why
        console.error("cannot read how files were shown last time", error);
        return DEFAULT_LOOK;
      }
    }
  },
  write: (look) => {
    storage.setItem(KEY, JSON.stringify(look));
  },
});
