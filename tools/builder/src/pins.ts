// Remembers which version of each shell package runs, outside the cache.

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { z } from "zod";

import { packageHash } from "./package";
import { readFile } from "./project-files";
import { publisherSchema } from "./publisher";

const pinSchema = z.object({
  lock: z.string(),
  manifest: z.string(),
  /** Absent for a shell from an address, or whose publisher wasn't checked. */
  publisher: publisherSchema.optional(),
  /** The package as the user names it, since the file's name is its hash. */
  spec: z.string(),
});

/** One version of a shell, and who published it. */
export type Pin = Omit<z.infer<typeof pinSchema>, "spec">;

/** The `package.json` and `bun.lock` that install one version of a shell. */
export type Installed = Pick<Pin, "lock" | "manifest">;

/** Where the pin of `spec` is kept in `pins`. */
export const pinFile = (pins: string, spec: string): string =>
  path.join(pins, `${packageHash(spec)}.json`);

/** The pin of `spec`, or `undefined` before it first runs. */
export const readPin = (pins: string, spec: string): Pin | undefined => {
  const file = pinFile(pins, spec);
  const text = readFile(file);
  if (text === undefined) {
    return undefined;
  } else {
    const { spec: _, ...pin } = parsePin(file, text);
    return pin;
  }
};

/** Every pin there is, with the package it's of, in order. */
export const readPins = (
  pins: string,
): readonly { readonly pin: Pin; readonly spec: string }[] =>
  (existsSync(pins) ? readdirSync(pins) : [])
    .filter((name) => name.endsWith(".json"))
    .map((name) => {
      const file = path.join(pins, name);
      const { spec, ...pin } = parsePin(file, readFileSync(file, "utf8"));
      return { pin, spec };
    })
    .sort((one, other) => (one.spec < other.spec ? -1 : 1));

const parsePin = (file: string, text: string): z.infer<typeof pinSchema> => {
  try {
    return pinSchema.parse(JSON.parse(text));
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
