// The files a build read past the import graph, such as those an alias or a
// glob leads to. Only the bundler finds them, so the cache keeps their list
// from a project's last build, and keys the next on what they hold then.

import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";

import type { Plugin } from "vite";
import { z } from "zod";

/** Files by their real paths, with their text. */
export type Found = ReadonlyMap<string, string>;

/**
 * Adds each module's file to `files`, but for those `skips` says are covered
 * already and any in `node_modules`, which the lockfile covers.
 *
 * Each is read before the bundler reads it, so an edit during the build reads
 * as a change at the next.
 */
export const findFiles = (
  files: Map<string, string>,
  skips: (file: string) => boolean,
): Plugin => ({
  load: {
    filter: { id: { exclude: /\/node_modules\// } },
    handler: (id) => {
      const file = id.replace(/\?.*$/, "");
      // A plugin may make up a path, which names no file.
      if (path.isAbsolute(file) && !skips(file) && existsSync(file)) {
        files.set(file, textOf(file));
      }
      return null;
    },
    order: "pre",
  },
  name: "domicile:find-files",
});

/** The files `list` names, as they are now. One since deleted is empty. */
export const foundIn = (list: string): Found =>
  new Map(
    listSchema
      .parse(JSON.parse(list))
      .map((file) => [file, existsSync(file) ? textOf(file) : ""]),
  );

const listSchema = z.array(z.string());

/** What {@link foundIn} reads. */
export const listOf = (found: Found): string =>
  JSON.stringify([...found.keys()].sort());

/**
 * `key`, a project's cache key, for a build of `entry` that `found` these too.
 *
 * It also covers:
 * - the entry's real path: `found` has real paths, which a link to another
 *   version of the project leaves behind.
 * - the names beside each file in the project, since a glob can match a new one.
 */
export const keyWith = (
  key: string,
  found: Found,
  entry: string,
  project: string,
): string => {
  const root = realpathSync(project);
  const directories = new Set(
    [...found.keys()]
      .map((file) => path.dirname(file))
      .filter((directory) =>
        `${directory}${path.sep}`.startsWith(`${root}${path.sep}`),
      ),
  );
  return new Bun.CryptoHasher("sha256")
    .update(
      JSON.stringify([
        key,
        realpathSync(entry),
        [...found].sort(([a], [b]) => (a < b ? -1 : 1)),
        [...directories].sort().map((directory) => namesIn(directory)),
      ]),
    )
    .digest("hex");
};

/** What `directory` holds, without hidden files, such as an editor's own. */
const namesIn = (directory: string): readonly string[] =>
  existsSync(directory)
    ? readdirSync(directory)
        .filter((name) => !name.startsWith("."))
        .sort()
    : [];

/** A file's text, a character for each byte, so any change shows. */
const textOf = (file: string): string => readFileSync(file, "latin1");
