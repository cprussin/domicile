// Waits out a shell's mistakes: reads it again after each edit until it reads.

import { setTimeout as sleep } from "node:timers/promises";

import { reasonFor } from "./failure";
import type { ReadFile } from "./graph";

/** How often the files are checked for an edit. */
const CHECK_EVERY_MS = 250;

/**
 * What `read` answers once it doesn't throw. It reads files with the
 * {@link ReadFile} it is given. Each time it throws, `failed` hears why, and
 * `read` runs again once one of those files changes or is made.
 */
export const onceItReads = async <T>(
  read: (file: ReadFile) => Promise<T> | T,
  readFile: ReadFile,
  failed: (why: string) => void,
  wait: () => Promise<unknown> = () => sleep(CHECK_EVERY_MS),
): Promise<T> => {
  for (;;) {
    const tried = new Map<string, string | undefined>();
    try {
      return await read((file) => {
        const text = readFile(file);
        tried.set(file, text);
        return text;
      });
    } catch (failure) {
      failed(reasonFor(failure));
    }
    while ([...tried].every(([file, text]) => readFile(file) === text)) {
      await wait();
    }
  }
};
