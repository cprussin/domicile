import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";

import { isInside } from "./reach";

const real = (file: string): string =>
  existsSync(file) ? realpathSync(file) : file;

/** Whether `directory` is the user's home, or above it. */
export const holdsHome = (directory: string): boolean =>
  isInside(real(directory), real(homedir()));
