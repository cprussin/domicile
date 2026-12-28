// The places marked with a letter, kept between windows in `localStorage`.

import { z } from "zod";

import type { Storage } from "./store";

const KEY = "marks";

const marksSchema = z.record(
  z.string(),
  z.object({ file: z.string().optional(), folder: z.string() }),
);

/** A folder, and the file in it that was picked. */
export type Mark = { file?: string | undefined; folder: string };

/** The marks, by letter. */
export type Marks = {
  read: () => Readonly<Record<string, Mark>>;
  write: (marks: Readonly<Record<string, Mark>>) => void;
};

export const marksIn = (storage: Storage): Marks => ({
  read: () => {
    const text = storage.getItem(KEY);
    if (text === null) {
      return {};
    } else {
      try {
        return marksSchema.parse(JSON.parse(text));
      } catch (error) {
        // biome-ignore lint/suspicious/noConsole: the app starts afresh; say why
        console.error("cannot read the marks", error);
        return {};
      }
    }
  },
  write: (marks) => {
    storage.setItem(KEY, JSON.stringify(marks));
  },
});
