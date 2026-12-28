// What a shell's install and build may reach: the shell's project and
// Domicile's install, and none of the user's other files or variables.
// `domicile-confine` holds each step to it. See
// docs/architecture/SHELL-BUILD-CONFINEMENT.md.

import path from "node:path";

import type { Exists, HoldsHome, Manifest } from "./project";
import { ancestors, listedPackages, workspacesOf } from "./project";

/** The sockets a confined step may open. */
export enum Sockets {
  None,
  /** Internet sockets, to install packages. */
  Internet,
  /** The dev server's own socket. */
  Listening,
}

/** What a confined step may reach, besides the system's own files. */
export type Reach = {
  readonly environment: Readonly<Record<string, string>>;
  readonly read: readonly string[];
  readonly sockets: Sockets;
  readonly installs: boolean;
  readonly write: readonly string[];
};

/** Variables' values, by name. */
export type Variables = Readonly<Record<string, string | undefined>>;

/** The files and variables a shell brings to its build. */
export type Ground = {
  /** Where its packages install: its project, or the workspace holding it. */
  readonly installs: string;
  /** What its build reads. */
  readonly read: readonly string[];
  /** The variables its own files name. */
  readonly variables: readonly string[];
};

/** `domicile-confine`'s arguments for `reach`, up to the program. */
export const confineArguments = (reach: Reach): readonly string[] => [
  ...reach.read.flatMap((file) => ["--read", file]),
  ...reach.write.flatMap((file) => ["--write", file]),
  ...SOCKETS[reach.sockets],
  ...(reach.installs ? ["--installs"] : []),
  "--",
];

const SOCKETS: Readonly<Record<Sockets, readonly string[]>> = {
  [Sockets.None]: [],
  [Sockets.Internet]: ["--internet"],
  [Sockets.Listening]: ["--listen"],
};

/** What picking a shell's ground asks of the user's files. */
export type Disk = {
  readonly exists: Exists;
  readonly holdsHome: HoldsHome;
  /** Whether a build may have written a file. */
  readonly isOutput: (file: string) => boolean;
  /** The `package.json` in a directory. */
  readonly manifestIn: (directory: string) => Manifest | undefined;
  /** A file's path with its links followed. */
  readonly real: (file: string) => string;
};

/**
 * The ground of a shell in the user's own files: its project, or the
 * workspace the project is in, the `node_modules` directories above it, and
 * the files and variables the user's own code names. The code of a package it
 * imports, or that a build wrote, names none.
 *
 * @param files - Every file the entry reaches, with its text.
 */
export const userGround = (
  project: string,
  files: ReadonlyMap<string, string>,
  manifest: Manifest | undefined,
  { exists, holdsHome, isOutput, manifestIn, real }: Disk,
): Ground => {
  const above = ancestors(project);
  const root =
    above.find(
      (directory) =>
        !holdsHome(directory) &&
        isWorkspace(
          workspacesOf(manifestIn(directory)),
          path.relative(directory, project),
        ),
    ) ?? project;
  const own = [...files].filter(
    ([file]) =>
      !file.split(path.sep).includes("node_modules") && !isOutput(file),
  );
  return {
    installs: root,
    read: [
      root,
      ...above
        .filter((directory) => !isInside(root, directory))
        .map((directory) => path.join(directory, "node_modules"))
        .filter(exists),
      ...manifestsAbove(root, exists),
      // A config is often a link to a file kept elsewhere.
      ...own
        .flatMap(([file]) => [...new Set([file, real(file)])])
        .filter((file) => !isInside(root, file) && !isInside(real(root), file)),
      ...[...listedPackages(manifest).values()].flatMap((version) => {
        const local = localPackage(project, version);
        return local === undefined || !exists(local) || holdsHome(local)
          ? []
          : [local];
      }),
    ],
    variables:
      manifest?.domicile?.outside === false
        ? []
        : variablesIn(own.map(([, text]) => text)),
  };
};

/** Whether a workspace with these `patterns` has the package in `directory`. */
const isWorkspace = (
  patterns: readonly string[],
  directory: string,
): boolean => {
  const matches = (pattern: string) =>
    new Bun.Glob(path.normalize(pattern).replace(/\/$/, "")).match(directory);
  return (
    patterns.some((pattern) => !pattern.startsWith("!") && matches(pattern)) &&
    !patterns.some(
      (pattern) => pattern.startsWith("!") && matches(pattern.slice(1)),
    )
  );
};

/** The ground of a shell installed as a package, whose code is its author's. */
export const packageGround = (project: string, exists: Exists): Ground => ({
  installs: project,
  read: [project, ...manifestsAbove(project, exists)],
  variables: [],
});

/**
 * Each `package.json` above `directory`: Vite and its tools look through them
 * for a workspace's, and stop at one they can't read.
 */
const manifestsAbove = (directory: string, exists: Exists): readonly string[] =>
  ancestors(path.dirname(directory))
    .map((above) => path.join(above, "package.json"))
    .filter(exists);

/** Whether `file` is `directory` or in it. */
export const isInside = (directory: string, file: string): boolean =>
  file === directory ||
  file.startsWith(
    directory.endsWith(path.sep) ? directory : directory + path.sep,
  );

/** The path a dependency's version names, if it names one. */
const localPackage = (project: string, version: string): string | undefined => {
  const named = /^(?:file:)?(\.{1,2}\/.*|\/.*)$/.exec(version)?.[1];
  return named === undefined ? undefined : path.resolve(project, named);
};

/** The variables `texts` read by name, as `process.env.NAME`. */
const variablesIn = (texts: readonly string[]): readonly string[] =>
  texts.flatMap((text) =>
    [...text.matchAll(/\bprocess\.env\.([A-Za-z_]\w*)/g)].map(
      ([, name = ""]) => name,
    ),
  );

/** The variables a package manager's settings name: `${TOKEN}` or `$TOKEN`. */
export const settingsVariables = (
  texts: readonly string[],
): readonly string[] =>
  texts.flatMap((text) =>
    [...text.matchAll(/\$\{?([A-Za-z_]\w*)/g)].map(([, name = ""]) => name),
  );

/** Variables every step gets: how programs are found, loaded and shown. */
const BASE = [
  "CI",
  "FORCE_COLOR",
  "HOME",
  "LANG",
  "LC_ALL",
  "LD_LIBRARY_PATH",
  "LOCALE_ARCHIVE",
  "NODE_ENV",
  "NO_COLOR",
  "PATH",
  "SOURCE_DATE_EPOCH",
  "TZ",
];

/** Variables that run the builder's own code in its compartments. */
const SANDBOX = [
  "BUN_JSC_useTailCalls",
  "BUN_OPTIONS",
  "DOMICILE_SANDBOX_REPORT_ONLY",
];

/** Variables that say how to reach the package registry. */
const REGISTRY = [
  "ALL_PROXY",
  "BUN_CONFIG_REGISTRY",
  "BUN_CONFIG_TOKEN",
  "HTTPS_PROXY",
  "HTTP_PROXY",
  "NO_PROXY",
  "NPM_CONFIG_REGISTRY",
  "NPM_CONFIG_TOKEN",
  "XDG_CONFIG_HOME",
  "all_proxy",
  "http_proxy",
  "https_proxy",
  "no_proxy",
  "npm_config_registry",
  "npm_config_token",
];

/** Variables naming the certificates the registry's is checked against. */
const CERTIFICATES = [
  "NIX_SSL_CERT_FILE",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_DIR",
  "SSL_CERT_FILE",
];

/** Each of `names` that is set in `variables`, with its value. */
const picked = (
  variables: Variables,
  names: readonly string[],
): Record<string, string> =>
  Object.fromEntries(
    names.flatMap((name) => {
      const value = variables[name];
      return value === undefined ? [] : [[name, value]];
    }),
  );

/** The files a user's package manager settings are in. */
export const settingsFiles = (variables: Variables): readonly string[] =>
  [variables.HOME, variables.XDG_CONFIG_HOME]
    .filter((directory) => directory !== undefined)
    .flatMap((directory) =>
      [".npmrc", ".bunfig.toml"].map((name) => path.join(directory, name)),
    );

/**
 * Where the packages of the project in `installs` are downloaded to. Each has
 * a cache of its own, since a lockfile says what a package's name and version
 * download, and another project would be given it.
 */
export const packageCache = (
  variables: Variables,
  cache: string,
  installs: string,
): string =>
  variables.BUN_INSTALL_CACHE_DIR ??
  path.join(
    cache,
    "install",
    new Bun.CryptoHasher("sha256").update(installs).digest("hex").slice(0, 16),
  );

/**
 * What installing packages into `installs` may reach: the internet, the
 * package cache, and the user's registry settings.
 *
 * @param settings - The settings files there are, with their text.
 */
export const installReach = (
  {
    bun,
    cache,
    installs,
    read,
    scratch,
  }: {
    readonly bun: string;
    readonly cache: string;
    readonly installs: string;
    readonly read: readonly string[];
    readonly scratch: string;
  },
  settings: ReadonlyMap<string, string>,
  variables: Variables,
  exists: Exists,
): Reach => ({
  environment: {
    ...picked(variables, [
      ...BASE,
      ...REGISTRY,
      ...CERTIFICATES,
      ...settingsVariables([...settings.values()]),
    ]),
    BUN_INSTALL_CACHE_DIR: cache,
    // A `git` dependency's `git` stops at settings it can't read.
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    TMPDIR: scratch,
  },
  installs: true,
  read: [
    bun,
    ...read,
    ...settings.keys(),
    ...Object.values(picked(variables, CERTIFICATES)).filter(exists),
  ],
  sockets: Sockets.Internet,
  write: [installs, cache, scratch],
});

/**
 * What a step that runs a shell's code may reach: what it reads, where it
 * writes, and `scratch`, for what its tools cache.
 */
export const buildReach = (
  {
    bun,
    domicile,
    ground,
    scratch,
    write,
  }: {
    readonly bun: string;
    readonly domicile: string;
    readonly ground: Ground;
    readonly scratch: string;
    readonly write: readonly string[];
  },
  variables: Variables,
): Reach => ({
  environment: {
    ...picked(variables, [...BASE, ...SANDBOX, ...ground.variables]),
    TMPDIR: scratch,
    XDG_CACHE_HOME: scratch,
  },
  installs: false,
  read: [bun, domicile, ...ground.read],
  sockets: Sockets.None,
  write: [scratch, ...write],
});
