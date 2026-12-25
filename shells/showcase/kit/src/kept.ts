// A value a shell keeps between runs. Every shell shares one origin, so the
// key names the shell and the value's version, and what is there is checked.

import { logger } from "@domicile-desktop/sdk/logger";
import type { z } from "zod";

const log = logger("showcase");

export type Kept<T> = { read: () => T; write: (value: T) => void };

export const kept = <T>(
  key: string,
  schema: z.ZodType<T>,
  initial: T,
): Kept<T> => ({
  read: () => {
    const written = localStorage.getItem(key);
    if (written === null) {
      return initial;
    } else {
      const parsed = schema.safeParse(jsonOf(written));
      if (parsed.success) {
        return parsed.data;
      } else {
        log.warn(`${key} held something else`, parsed.error);
        return initial;
      }
    }
  },
  write: (value) => {
    localStorage.setItem(key, JSON.stringify(value));
  },
});

/** `written` read as JSON, or `undefined` when it is not. */
const jsonOf = (written: string): unknown => {
  try {
    return JSON.parse(written);
  } catch {
    return undefined;
  }
};
