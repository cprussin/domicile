// The files a build read past the import graph, such as those an alias or a
// glob leads to. Only the bundler finds them, so the cache keeps their list
// from a project's last build, and keys the next on what they hold then.

import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import path from "node:path";

import type { Plugin } from "vite";
import { z } from "zod";

/** Files by their real paths, each with a hash of what it held. */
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
      if (path.isAbsolute(file) && !skips(file) && isFile(file)) {
        files.set(file, hashOf(file));
      }
      return null;
    },
    order: "pre",
  },
  name: "domicile:find-files",
});

/**
 * The files `list` names from `project`, as they are now. One since deleted is
 * empty.
 */
export const foundIn = (list: string, project: string): Found => {
  const root = realpathSync(project);
  return new Map(
    listSchema
      .parse(JSON.parse(list))
      .map((name) => path.resolve(root, name))
      .map((file) => [file, isFile(file) ? hashOf(file) : ""]),
  );
};

const listSchema = z.array(z.string());

/** What a build `found`, for {@link readBy} to read in another program. */
export const passed = (found: Found): string => JSON.stringify([...found]);

/** What the program that wrote `text` found. */
export const readBy = (text: string): Found =>
  new Map(foundSchema.parse(JSON.parse(text)));

const foundSchema = z.array(z.tuple([z.string(), z.string()]));

/** What {@link foundIn} reads. */
export const listOf = (found: Found, project: string): string =>
  JSON.stringify(namedFrom(project, found).map(([name]) => name));

/**
 * What was `found`, named from `project`'s real path: that stays the same when
 * an update moves the project there, or a link to it goes to another version.
 */
const namedFrom = (
  project: string,
  found: Found,
): readonly (readonly [string, string])[] => {
  const root = realpathSync(project);
  return [...found]
    .map(([file, hash]) => [path.relative(root, file), hash] as const)
    .sort(([a], [b]) => (a < b ? -1 : 1));
};

/**
 * `key`, a project's cache key, for a build that `found` these too. It also
 * covers the names beside each file in the project, since a glob can match a
 * new one.
 */
export const keyWith = (key: string, found: Found, project: string): string => {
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
        namedFrom(project, found),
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

const hashOf = (file: string): string =>
  new Bun.CryptoHasher("sha256").update(readFileSync(file)).digest("hex");

/** Whether `file` is one. A shell's code may name a pipe, which never ends. */
const isFile = (file: string): boolean =>
  statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
