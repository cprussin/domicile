// A copy of an Electron install's `resources/` that Node can load an app from:
// archives extracted, everything else linked.

import { createHash } from "node:crypto";
import {
  access,
  mkdir,
  mkdtemp,
  readdir,
  rename,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { Result } from "@cprussin/option-result";
import { Ok } from "@cprussin/option-result";

import { extractAsar } from "./asar.ts";

/**
 * The mirror of `resources` under `cache`, made if missing; `resources` itself
 * when it holds no archive, as Node can load it. Each `*.asar` in
 * `resources` is extracted to a directory of the same name, and every other
 * entry is a symlink. The install directory holding `resources` is mirrored
 * the same way one level up, so a path the app builds with `..` resolves.
 *
 * Mirrors are keyed by the archives' paths, sizes and times, so an updated app
 * gets a new mirror and an unchanged one reuses its old one. Each start marks
 * its mirror as started and in use, for `sweepMirrors`.
 *
 * @returns The `resources` directory to run from, or why an archive couldn't be
 *   read.
 */
export const mirrorResources = async (
  resources: string,
  cache: string,
): Promise<Result<string, string>> => {
  const archives = (await readdir(resources)).filter((name) =>
    name.endsWith(".asar"),
  );
  if (archives.length === 0) {
    return Ok(resources);
  }
  const root = join(cache, await mirrorKey(resources, archives));
  await mkdir(cache, { recursive: true });
  // Before looking for the mirror, so no sweep deletes it once it is found.
  await writeFile(`${root}.host-${process.pid}`, "");
  const made: Result<string, string> = (await exists(root))
    ? Ok(root)
    : await makeMirror(resources, archives, root);
  return made.mapAsync(async () => {
    const now = new Date();
    await utimes(root, now, now);
    return join(root, basename(resources));
  });
};

/** How long a mirror is kept after its app's last start: 30 days. */
const KEPT_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Deletes from `cache` the mirrors no app has started from in 30 days, such
 * as those of versions since updated, and what hosts that were killed left.
 * A mirror a running host uses stays.
 */
export const sweepMirrors = async (cache: string) => {
  const names = await readdir(cache);
  const owned = await Promise.all(
    names.flatMap((name) => {
      const [, key, pid] = /^(.+)\.(?:host|partial)-(\d+)/.exec(name) ?? [];
      return key === undefined
        ? []
        : [exists(`/proc/${pid}`).then((runs) => ({ key, name, runs }))];
    }),
  );
  const inUse = new Set(owned.filter(({ runs }) => runs).map(({ key }) => key));
  const owners = new Set(owned.map(({ name }) => name));
  await Promise.all([
    ...owned
      .filter(({ runs }) => !runs)
      .map(({ name }) => remove(join(cache, name))),
    ...names
      .filter((name) => !owners.has(name) && !inUse.has(name))
      .map((name) => removeUnused(join(cache, name))),
  ]);
};

const removeUnused = async (root: string) => {
  try {
    const { mtimeMs } = await stat(root);
    if (Date.now() - mtimeMs > KEPT_MS) {
      // Renamed first: a sweep cut short leaves no mirror with files missing.
      const doomed = `${root}.partial-${process.pid}-swept`;
      await rename(root, doomed);
      await remove(doomed);
    }
  } catch (error) {
    // Gone already: apps that start together sweep together.
    if (
      !(error instanceof Error && "code" in error && error.code === "ENOENT")
    ) {
      throw error;
    }
  }
};

const remove = (path: string) => rm(path, { force: true, recursive: true });

/**
 * Makes the mirror at `root`, in a directory of this start's own until it is
 * whole: an app opened twice makes its mirror twice, and one of them is kept.
 */
const makeMirror = async (
  resources: string,
  archives: readonly string[],
  root: string,
): Promise<Result<string, string>> => {
  const partial = await mkdtemp(`${root}.partial-${process.pid}-`);
  try {
    const built = await buildMirror(resources, archives, partial);
    return await built.mapAsync(async () => {
      await renameUnlessMade(partial, root);
      return root;
    });
  } finally {
    await remove(partial);
  }
};

/** Renames `partial` to `root`, unless another start has made it. */
const renameUnlessMade = async (partial: string, root: string) => {
  try {
    await rename(partial, root);
  } catch (error) {
    if (
      !(
        error instanceof Error &&
        "code" in error &&
        (error.code === "ENOTEMPTY" || error.code === "EEXIST")
      )
    ) {
      throw error;
    }
  }
};

/** Goes up when mirrors made before are no longer to be used. */
const MIRROR_VERSION = 2;

const mirrorKey = async (resources: string, archives: readonly string[]) => {
  const stamps = await Promise.all(
    archives.map(async (name) => {
      const { mtimeMs, size } = await stat(join(resources, name));
      return { mtimeMs, name, size };
    }),
  );
  return createHash("sha256")
    .update(JSON.stringify({ resources, stamps, version: MIRROR_VERSION }))
    .digest("hex")
    .slice(0, 32);
};

const buildMirror = async (
  resources: string,
  archives: readonly string[],
  root: string,
): Promise<Result<string, string>> => {
  const install = dirname(resources);
  const mirror = join(root, basename(resources));
  await mkdir(mirror, { recursive: true });
  await linkEntries(install, root, [basename(resources)]);
  await linkEntries(resources, mirror, archives);
  return extractAll(resources, archives, mirror);
};

const linkEntries = async (
  from: string,
  to: string,
  skip: readonly string[],
) => {
  const names = (await readdir(from)).filter((name) => !skip.includes(name));
  await Promise.all(
    names.map((name) => symlink(join(from, name), join(to, name))),
  );
};

const extractAll = async (
  resources: string,
  archives: readonly string[],
  mirror: string,
): Promise<Result<string, string>> => {
  let outcome: Result<string, string> = Ok(mirror);
  for (const name of archives) {
    outcome = await outcome.andThenAsync(async () =>
      (await extractAsar(join(resources, name), join(mirror, name))).map(
        () => mirror,
      ),
    );
  }
  return outcome;
};

const exists = async (path: string) => {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return false;
    } else {
      throw error;
    }
  }
};
