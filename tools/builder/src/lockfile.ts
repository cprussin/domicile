// Reads which packages a `bun.lock` installs.

import { z } from "zod";

import { printable } from "./printable";
import type { Release } from "./publisher";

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

export enum OriginKind {
  Address,
  Npm,
  OtherRegistry,
}

/** Where a package came from. */
export const Origin = {
  /** The place the user named, such as a GitHub repository. */
  Address: () => ({ kind: OriginKind.Address as const }),
  Npm: (release: Release) => ({ kind: OriginKind.Npm as const, release }),
  /** A registry that isn't npm's, which npm shouldn't hear about. */
  OtherRegistry: () => ({ kind: OriginKind.OtherRegistry as const }),
};

export type Origin = ReturnType<(typeof Origin)[keyof typeof Origin]>;

/** Where `lock` installs the shell `name` from. */
export const originOf = (lock: string, name: string): Origin => {
  const entry = lockSchema.parse(Bun.JSONC.parse(lock)).packages[name];
  if (entry === undefined) {
    throw new Error(`domicile-builder: the lockfile has no ${name}`);
  } else {
    const registry = registryEntry.safeParse(entry);
    if (registry.success) {
      const [resolved, tarball, , integrity] = registry.data;
      return tarball === ""
        ? Origin.Npm({ ...parted(resolved), sha512: sha512In(integrity) })
        : Origin.OtherRegistry();
    } else {
      return Origin.Address();
    }
  }
};

/** A registry's package: where it's from if that isn't npm, and its hash. */
const registryEntry = z.tuple([
  z.string(),
  z.string(),
  z.unknown(),
  z.string(),
]);

/** The SHA-512 in `integrity` in hex, or `undefined` for a weaker hash. */
const sha512In = (integrity: string): string | undefined => {
  const base64 = /^sha512-(.+)$/.exec(integrity)?.[1];
  return base64 === undefined
    ? undefined
    : Buffer.from(base64, "base64").toString("hex");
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
