// Remembers which version of each shell package runs, outside the cache.

import {
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { z } from "zod";

import { packageHash } from "./package";
import { readFile } from "./project-files";

const pinSchema = z.object({
  lock: z.string(),
  manifest: z.string(),
  /** The package as the user names it, since the file's name is its hash. */
  spec: z.string(),
});

/** The `package.json` and `bun.lock` that install one version of a shell. */
export type Pin = Omit<z.infer<typeof pinSchema>, "spec">;

/** Where the pin of `spec` is kept in `pins`. */
export const pinFile = (pins: string, spec: string): string =>
  path.join(pins, `${packageHash(spec)}.json`);

/** The pin of `spec`, or `undefined` before it first runs. */
export const readPin = (pins: string, spec: string): Pin | undefined => {
  const file = pinFile(pins, spec);
  const text = readFile(file);
  return text === undefined ? undefined : parsePin(file, text);
};

const parsePin = (file: string, text: string): Pin => {
  try {
    const { lock, manifest } = pinSchema.parse(JSON.parse(text));
    return { lock, manifest };
  } catch (error) {
    throw new Error(
      `domicile-builder: ${file}, which says which version of a shell to run, can't be read. Remove it to install the newest version.`,
      { cause: error },
    );
  }
};

/** Pin `spec`. A write that is cut short leaves the last pin. */
export const writePin = (pins: string, spec: string, pin: Pin): void => {
  mkdirSync(pins, { recursive: true });
  const making = mkdtempSync(path.join(pins, "pin-"));
  try {
    const made = path.join(making, "pin.json");
    writeFileSync(made, `${JSON.stringify({ spec, ...pin }, undefined, 2)}\n`);
    renameSync(made, pinFile(pins, spec));
  } finally {
    rmSync(making, { force: true, recursive: true });
  }
};
