// Reads which packages a `bun.lock` installs.

import { z } from "zod";

import { printable } from "./printable";

/** Each package's entry begins with what it resolved to, `name@version`. */
const lockSchema = z.looseObject({
  packages: z
    .record(z.string(), z.tuple([z.string()]).rest(z.unknown()))
    .default({}),
});

/** The versions a lockfile installs of each package, by name. */
export type Locked = ReadonlyMap<string, readonly string[]>;

/** A package at other versions than before. None at all means it's absent. */
export type PackageChange = {
  readonly from: readonly string[];
  readonly name: string;
  readonly to: readonly string[];
};

export const lockedPackages = (lock: string): Locked => {
  const resolved = Object.values(
    lockSchema.parse(Bun.JSONC.parse(lock)).packages,
  ).map(([entry]) => parted(entry));
  return new Map(
    resolved.map(({ name }) => [
      name,
      [
        ...new Set(
          resolved
            .filter((other) => other.name === name)
            .map(({ version }) => version),
        ),
      ].sort(),
    ]),
  );
};

/** The version of the shell `name` that `lock` installs. */
export const shellVersion = (lock: string, name: string): string => {
  const version = lockedPackages(lock).get(name)?.[0];
  if (version === undefined) {
    throw new Error(`domicile-builder: the lockfile has no ${name}`);
  } else {
    return version;
  }
};

/** What `after` installs differently from `before`, besides `shell` itself. */
export const packageChanges = (
  shell: string,
  before: Locked,
  after: Locked,
): readonly PackageChange[] =>
  [...new Set([...before.keys(), ...after.keys()])]
    .filter((name) => name !== shell)
    .sort()
    .map((name) => ({
      from: before.get(name) ?? [],
      name,
      to: after.get(name) ?? [],
    }))
    .filter(({ from, to }) => from.join() !== to.join());

/** `name@version`, with a repository's commit cut to what people read. */
const parted = (entry: string): { name: string; version: string } => {
  const at = entry.indexOf("@", 1);
  const version = entry.slice(at + 1);
  const commit = /#([0-9a-f]{7})[0-9a-f]*$/.exec(version)?.[1];
  return {
    name: printable(entry.slice(0, at)),
    version: printable(commit ?? version),
  };
};
