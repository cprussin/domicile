import { lstatSync, readdirSync } from "node:fs";
import path from "node:path";

/**
 * Throw unless `made`, which a confined step left, is a file or a directory of
 * them. Reading a pipe would wait for good.
 */
export const checkFiles = (made: string): void => {
  const found = lstatSync(made);
  if (found.isDirectory()) {
    for (const name of readdirSync(made)) {
      checkFiles(path.join(made, name));
    }
  } else if (!found.isFile()) {
    throw new Error(
      `domicile-builder: the build left ${made}, which is not a file`,
    );
  }
};
