// Installs a shell's packages with bun, in a box that reaches the internet and
// none of the user's files but the project's.

import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import { confined } from "./confined";
import { readFile } from "./project-files";
import type { Ground } from "./reach";
import { installReach, packageCache, settingsFiles } from "./reach";
import { withScratch } from "./scratch";
import { variables } from "./variables";

/** Domicile's install, the cache, and what makes a box. */
export type Install = {
  readonly cache: string;
  readonly confine: string;
  readonly domicile: string;
  /**
   * The project whose downloads to use, for one that is installed elsewhere
   * first. Unset, each uses its own.
   */
  readonly downloadsOf?: string;
};

/** A project to install into, with the ground it stands on. */
export type Project = {
  readonly ground: Ground;
  /** Where bun runs. Never a downloaded package's, whose settings it'd use. */
  readonly project: string;
};

/**
 * Puts packages where an update compares them, whatever the user's bun does by
 * default: isolated ones are in `node_modules/.bun`, with links to them.
 */
export const HOISTED = ["--linker", "hoisted"];

/** A project's own package manager settings. */
const SETTINGS = [".npmrc", "bunfig.toml"];

/**
 * Run bun with `args` in `project`, where it may install `ground`'s packages,
 * and return what it printed.
 */
export const runBun = async (
  { ground, project }: Project,
  { cache, confine, downloadsOf }: Install,
  args: readonly string[],
): Promise<string> => {
  const settings = new Map(
    [
      ...settingsFiles(variables),
      ...[ground.installs, project].flatMap((directory) =>
        SETTINGS.map((name) => path.join(directory, name)),
      ),
    ].flatMap((file) => {
      const text = readFile(file);
      return text === undefined ? [] : [[file, text]];
    }),
  );
  const packages = packageCache(
    variables,
    cache,
    downloadsOf ?? ground.installs,
  );
  mkdirSync(packages, { recursive: true });
  const printed: string[] = [];
  try {
    await withScratch(
      cache,
      (scratch) =>
        confined(
          {
            command: [process.execPath, ...args],
            confine,
            cwd: project,
            reach: installReach(
              {
                bun: process.execPath,
                cache: packages,
                installs: ground.installs,
                read: ground.read,
                scratch,
              },
              settings,
              variables,
              existsSync,
            ),
          },
          {
            error: () => undefined,
            log: () => undefined,
            printed: (line) => {
              printed.push(line);
            },
          },
        ).done,
    );
  } catch (error) {
    throw new Error(
      `domicile-builder: \`bun ${args.join(" ")}\` in ${project} failed:\n${String(error)}`,
      { cause: error },
    );
  }
  return printed.join("\n");
};
