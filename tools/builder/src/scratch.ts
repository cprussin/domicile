import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from "node:fs";
import path from "node:path";

/**
 * Run `step` with a new directory in the cache for a confined step to write
 * in, which is gone once it ends.
 */
export const withScratch = async <T>(
  cache: string,
  step: (scratch: string) => Promise<T>,
): Promise<T> => {
  mkdirSync(cache, { recursive: true });
  const scratch = mkdtempSync(path.join(cache, `step-${process.pid}-`));
  try {
    return await step(scratch);
  } finally {
    rmSync(scratch, { force: true, recursive: true });
  }
};

/**
 * Delete the directories in the cache of builders that were killed. What can't
 * be deleted stays for the next time, as nothing uses it.
 */
export const sweepScratch = (cache: string): void => {
  for (const name of existsSync(cache) ? readdirSync(cache) : []) {
    const pid = /^step-(\d+)-/.exec(name)?.[1];
    if (pid !== undefined && !existsSync(`/proc/${pid}`)) {
      try {
        rmSync(path.join(cache, name), { force: true, recursive: true });
      } catch (error) {
        process.stderr.write(
          `domicile-builder: cannot delete an unfinished step: ${String(error)}\n`,
        );
      }
    }
  }
};
