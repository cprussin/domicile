import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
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
  const scratch = mkdtempSync(path.join(cache, "step-"));
  try {
    return await step(scratch);
  } finally {
    rmSync(scratch, { force: true, recursive: true });
  }
};
