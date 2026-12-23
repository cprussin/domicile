// Finds an entry's project, lists the packages it lacks, and computes the
// build cache key.

import { isBuiltin } from "node:module";
import path from "node:path";

import { z } from "zod";

import { packageOf } from "./graph";

/** Whether a file exists. */
export type Exists = (file: string) => boolean;

const packagesSchema = z.record(z.string(), z.string()).optional();

/** The `package.json` fields used here; other fields pass through. */
const manifestSchema = z.looseObject({
  dependencies: packagesSchema,
  devDependencies: packagesSchema,
  domicile: z
    .looseObject({
      /** `false` when an unlisted package is an error, not installed. */
      installs: z.boolean().optional(),
    })
    .optional(),
  optionalDependencies: packagesSchema,
  peerDependencies: packagesSchema,
});

export type Manifest = z.infer<typeof manifestSchema>;

/** Parse a project's `package.json`. Throws if it is invalid. */
export const parseManifest = (text: string): Manifest =>
  manifestSchema.parse(JSON.parse(text));

/**
 * Packages always taken from Domicile's install, never the project's.
 *
 * Domicile's packages must match the running Domicile's protocol, and the
 * user's code and manganese must share one React.
 */
const FROM_DOMICILE = /^(@domicile-desktop\/.+|react|react-dom)$/;

/**
 * A package's name. An import that has none is a path alias, a plugin's
 * virtual module or a URL, which the project's vite config or the browser
 * resolves.
 */
const PACKAGE_NAME = /^(@[a-z\d][\w.-]*\/)?[a-z\d][\w.-]*$/i;

/** Whether an import of `specifier` could be of a package. */
export const namesPackage = (specifier: string): boolean =>
  PACKAGE_NAME.test(packageOf(specifier));

/**
 * The directory whose `package.json` and `bun.lock` hold an entry's packages:
 * the nearest ancestor with a `package.json`, or else the entry's own
 * directory, where one is created.
 */
export const projectOf = (entry: string, exists: Exists): string => {
  const own = path.dirname(path.resolve(entry));
  return nearestProject(own, exists) ?? own;
};

/**
 * What names the shell `entry` starts, when the user agrees to it: the
 * `directory` of its package, whose `manifest` says it is a shell's, or else
 * the entry. A directory of any other files holds more shells than the one
 * agreed to. `domicile` names a built module the same way.
 */
export const specOf = (
  entry: string,
  directory: string,
  manifest: Manifest | undefined,
): string =>
  manifest?.domicile === undefined ? path.resolve(entry) : directory;

/** The names vite looks for a config under, in its order. */
const VITE_CONFIGS = [
  "vite.config.js",
  "vite.config.mjs",
  "vite.config.ts",
  "vite.config.cjs",
  "vite.config.mts",
  "vite.config.cts",
];

/**
 * A name in a project's directory that sets how its build runs, whatever
 * imports it: `.env` files, `tsconfig.json`, and the config of a tool a vite
 * plugin runs, such as `uno.config.ts`.
 */
const SETTINGS =
  /^(\.env(\..+)?|tsconfig.*\.json|.+\.config\.[cm]?[jt]s(on)?)$/;

/** The files of the project's directory, named by `names`, that are settings. */
export const settingsOf = (
  project: string,
  names: readonly string[],
): string[] =>
  names
    .filter((name) => SETTINGS.test(name))
    .map((name) => path.join(project, name));

/** The project's own vite config, if it has one. */
export const viteConfigOf = (
  project: string,
  exists: Exists,
): string | undefined =>
  VITE_CONFIGS.map((name) => path.join(project, name)).find(exists);

/** `directory` or its nearest ancestor with a `package.json`, if any. */
const nearestProject = (
  directory: string,
  exists: Exists,
): string | undefined => {
  const parent = path.dirname(directory);
  if (exists(path.join(directory, "package.json"))) {
    return directory;
  } else if (parent === directory) {
    return undefined;
  } else {
    return nearestProject(parent, exists);
  }
};

/**
 * Packages in `imported` that must be installed: every one but Domicile's and
 * the runtime's built-in modules, sorted.
 */
export const neededPackages = (
  imported: ReadonlySet<string>,
): readonly string[] =>
  [...imported]
    .filter(
      (name) =>
        PACKAGE_NAME.test(name) &&
        !FROM_DOMICILE.test(name) &&
        !isBuiltin(name),
    )
    .sort();

/** The {@link neededPackages} that `manifest` does not list. */
export const missingPackages = (
  imported: ReadonlySet<string>,
  manifest: Manifest | undefined,
): readonly string[] => {
  const listed = listedPackages(manifest);
  return neededPackages(imported).filter((name) => !listed.has(name));
};

/** Every package `manifest` lists, by name, with the version it asks for. */
export const listedPackages = (
  manifest: Manifest | undefined,
): ReadonlyMap<string, string> =>
  new Map(
    [
      manifest?.dependencies,
      manifest?.devDependencies,
      manifest?.optionalDependencies,
      manifest?.peerDependencies,
    ].flatMap((packages) => Object.entries(packages ?? {})),
  );

/** Refuse to install `missing` for a project whose manifest says not to. */
export const checkInstalls = (
  missing: readonly string[],
  manifest: Manifest | undefined,
): void => {
  if (missing.length > 0 && manifest?.domicile?.installs === false) {
    throw new Error(
      `domicile-builder: ${missing.join(", ")}: not a package this shell may use. Its package.json lists the ones it can.`,
    );
  }
};

/**
 * The {@link neededPackages} an installed package in `directory` can't reach,
 * such as a tool for its vite config, each at the version `manifest` asks for.
 */
export const uninstalledPackages = (
  imported: ReadonlySet<string>,
  directory: string,
  manifest: Manifest | undefined,
  exists: Exists,
): readonly string[] => {
  const listed = listedPackages(manifest);
  return neededPackages(imported)
    .filter((name) => !isInstalled(name, directory, exists))
    .map((name) => {
      const version = listed.get(name);
      return version === undefined ? name : `${name}@${version}`;
    });
};

/** Whether `directory` or one above it has the package `name` installed. */
const isInstalled = (
  name: string,
  directory: string,
  exists: Exists,
): boolean => {
  const parent = path.dirname(directory);
  return (
    exists(path.join(directory, "node_modules", name, "package.json")) ||
    (parent !== directory && isInstalled(name, parent, exists))
  );
};

/**
 * The build cache key: a hash of the user's files and settings, the lockfile and
 * the Domicile install: its path and its version. A package upgrade replaces the
 * install at the same path.
 */
export const cacheKey = (
  files: ReadonlyMap<string, string>,
  lockfile: string,
  domicile: string,
  version: string,
): string => {
  const hash = new Bun.CryptoHasher("sha256");
  for (const [file, text] of [...files].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    hash.update(`${file}\0${text}\0`);
  }
  hash.update(`${lockfile}\0${domicile}\0${version}`);
  return hash.digest("hex");
};

/** The manganese package directory in a Domicile install. */
export const manganeseIn = (domicile: string): string =>
  path.join(domicile, "shells", "manganese", "shell");
