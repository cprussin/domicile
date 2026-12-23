// Reads files that may not be there.

import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import type { ReadFile } from "./graph";
import type { Manifest } from "./project";
import { parseManifest } from "./project";

/** A file's text, or `undefined` if there is no file. */
export const readFile = (file: string): string | undefined =>
  existsSync(file) && statSync(file).isFile()
    ? readFileSync(file, "utf8")
    : undefined;

/** The project's `package.json`, or `undefined` if it has none. */
export const manifestOf = (
  project: string,
  read: ReadFile = readFile,
): Manifest | undefined => {
  const text = read(path.join(project, "package.json"));
  return text === undefined ? undefined : parseManifest(text);
};
