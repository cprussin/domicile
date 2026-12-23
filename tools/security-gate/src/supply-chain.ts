import { posix } from "node:path";

import { z } from "zod";

import type { ChangedContent } from "./changed-content";
import type { Finding } from "./finding";
import { hasDuplicateKey } from "./json-keys";
import { holdsUncounted, isUncounted, workspaceInstalls } from "./package-of";

/** The files whose before and after text the supply-chain rules read. */
export const SUPPLY_CHAIN_FILES = new Bun.Glob(
  "{**/package.json,**/Cargo.toml,**/*.rs,**/bun.lock,**/Cargo.lock,**/flake.lock,**/*.nix}",
);

/** Nix builtins and fetchers that download, and the attributes that make a derivation fixed-output (it may use the network). */
const NIX_FETCHES =
  /\b(?:fetch[A-Z]\w*\b(?!\s*=)|fetch(?:url|zip|git|hg|svn|cvs|patch2?|tarball)|getFlake|outputHash(?:Mode)?)\b/gu;

const NIX_URL = /"(https?:\/\/[^/"]+(?:\/[^/"]+){0,2})/gu;

/** What says which repository, revision or package a fetcher that takes no URL fetches, and what a fixed-output derivation ends up with. */
const NIX_NAMED =
  /\b(?:owner|repo|rev|tag|pname|crateName|outputHash)"?\s*(?:=|$|#|\/\*)|\binherit\b.*\b(?:owner|repo|rev|tag|pname|crateName|outputHash)\b/u;

const packageJson = z.looseObject({
  trustedDependencies: z.array(z.string()).optional(),
});

const cargoToml = z.looseObject({
  // A `[[bin]]` built from a test, example or website file.
  bin: z.unknown().optional(),
  // Any of it can make the crate a proc macro (`proc-macro`, the old
  // `proc_macro`, `crate-type = ["proc-macro"]`), which runs at build time.
  lib: z.unknown().optional(),
  package: z.looseObject({ build: z.unknown().optional() }).optional(),
  // `[project]`, Cargo's old name for `[package]`, held whole.
  project: z.unknown().optional(),
});

const flakeLock = z.object({
  nodes: z.record(
    z.string(),
    z.looseObject({
      locked: z.unknown().optional(),
      original: z.unknown().optional(),
    }),
  ),
});

/**
 * Flags what brings in code from outside the repository or runs it at install
 * or build time: a package or crate new to a lockfile, an install or build
 * script, a flake input from a new place or at a new revision, and a Nix
 * download from a new place. A workspace package's own scripts are source like
 * any other, so they pass. A new version of a package or crate already there
 * passes.
 */
export const supplyChainFindings = (
  files: readonly ChangedContent[],
): Finding[] =>
  files.flatMap((file) => {
    const name = file.path.split("/").at(-1) ?? file.path;
    if (name.endsWith(".nix")) {
      return nixFindings(file);
    } else if (name.endsWith(".rs") && name !== "build.rs") {
      return outsideSourceFindings(file);
    } else {
      switch (name) {
        case "bun.lock":
          return [
            ...duplicateKeyFindings(file),
            ...(file.before !== undefined && file.after === undefined
              ? [
                  finding(
                    file.path,
                    "new-dependency",
                    "It removes the lockfile, so bun install resolves every dependency afresh, from wherever package.json says.",
                    file.before,
                  ),
                ]
              : []),
            ...newNames(
              file,
              bunLockNames,
              "A package new to the lockfile, from npm.",
            ),
            ...newNames(
              file,
              bunLockSources,
              "A package the lockfile installs from somewhere other than npm at a plain version: a tarball URL, git, GitHub, a file or link, or another registry.",
            ),
            ...newNames(
              file,
              bunLockAliases,
              "A package the lockfile installs under another package's name, so code that loads that name runs it.",
            ),
            ...patchedDependencyFindings(file, (text) => bunLock(text)),
            ...uncountedInstallFindings(file),
          ];
        case "Cargo.lock":
          return newNames(
            file,
            cargoLockCrates,
            "A crate new to the lockfile, from crates.io, or from anywhere else: a git repository (at each commit) or another registry.",
          );
        case "package.json":
          return packageJsonFindings(file);
        case "Cargo.toml":
          return cargoTomlFindings(file);
        case "build.rs":
          // Any change: what a build script writes (`OUT_DIR` code the crate
          // `include!`s) is code no reader sees.
          return file.after === undefined
            ? []
            : [
                finding(
                  file.path,
                  "build-script",
                  file.before === undefined
                    ? "A new build script, which runs at build time."
                    : "A changed build script, which runs at build time and can write code the crate compiles.",
                  new Bun.CryptoHasher("sha256")
                    .update(file.after)
                    .digest("hex"),
                ),
              ];
        case "flake.lock":
          return flakeLockFindings(file);
        default:
          return [];
      }
    }
  });

const newNames = (
  file: ChangedContent,
  names: (text: string) => Set<string>,
  why: string,
): Finding[] => {
  const before = names(file.before ?? "");
  const added = [...names(file.after ?? "")]
    .filter((name) => !before.has(name))
    .sort();
  return added.length > 0
    ? [finding(file.path, "new-dependency", why, JSON.stringify(added))]
    : [];
};

/**
 * The name of each package the lockfile installs, from its parsed `packages`
 * entries, leaving out the workspace's own. A lockfile that doesn't parse is
 * one name, its whole text.
 */
const bunLockNames = (text: string): Set<string> => {
  if (text === "") {
    return new Set();
  }
  const packages = lockPackages(text);
  return packages === undefined
    ? new Set([text])
    : new Set(
        packages.flatMap(({ name, workspace }) =>
          workspace ? [] : [name ?? ""],
        ),
      );
};

/** A lockfile package entry: where it's installed, and what from. */
type LockPackage = {
  readonly path: string;
  readonly spec: unknown;
  readonly registry: unknown;
  /** The name in its spec: up to the first `@` after an optional scope. */
  readonly name: string | undefined;
  /** What follows that `@`. */
  readonly version: string | undefined;
  /** Whether it is one of the workspace's own packages: `workspace:<path>`, where `<path>` is one of the lockfile's `workspaces`. */
  readonly workspace: boolean;
};

/** `text`'s `packages` entries, or `undefined` for a lockfile that doesn't parse. */
const lockPackages = (text: string): LockPackage[] | undefined => {
  const lock = bunLock(text);
  const packages = lock?.packages;
  const workspaces = lock?.workspaces;
  if (
    typeof packages !== "object" ||
    packages === null ||
    typeof workspaces !== "object" ||
    workspaces === null
  ) {
    return undefined;
  }
  return Object.entries(packages).map(([path, entry]) => {
    const [spec, registry] = Array.isArray(entry) ? entry : [];
    const at =
      typeof spec === "string"
        ? spec.indexOf("@", spec.startsWith("@") ? 1 : 0)
        : -1;
    const name = at > 0 ? (spec as string).slice(0, at) : undefined;
    const version = at > 0 ? (spec as string).slice(at + 1) : undefined;
    const workspace =
      version?.startsWith("workspace:") === true &&
      Object.hasOwn(workspaces, version.slice("workspace:".length)) &&
      version.slice("workspace:".length) !== "";
    return { name, path, registry, spec, version, workspace };
  });
};

/**
 * Holds each bun.lock entry the change makes install a package whose code
 * counts for nothing (a test, example or website package, or the repository's
 * own) under a name code already loads: an alias (`"innocent":
 * "workspace:@d/test-x@*"`), an override that swaps a dependency's
 * dependency for one, a name that installed something else before, or a
 * name a dependency loads (an optional peer, which bun links to a workspace
 * package of that name). Code
 * that loads that name, unchanged and so not read again, or inside a
 * dependency, which nothing reads, would run it unread. A new test package
 * installed by its own name, and one moved between such places, pass.
 */
const uncountedInstallFindings = (file: ChangedContent): Finding[] => {
  if (file.after === undefined) {
    return [];
  }
  const before = new Map(
    (lockPackages(file.before ?? "") ?? []).map(({ path, spec }) => [
      path,
      JSON.stringify(spec),
    ]),
  );
  const workspaceBefore = new Map(
    workspaceInstalls(file.before ?? "").map((install) => [
      install.key,
      install,
    ]),
  );
  const wanted = namesDependenciesLoad(file.after);
  const held = workspaceInstalls(file.after)
    .filter(({ installedAs, key, name, root }) => {
      if (!holdsUncounted(root)) {
        return false;
      }
      const was = workspaceBefore.get(key);
      if (was?.name === name && was.root === root) {
        return false;
      }
      return !(
        installedAs === name &&
        !wanted.has(name) &&
        (was === undefined ? !before.has(key) : holdsUncounted(was.root))
      );
    })
    .map(({ key, name, root }) => `${key} ${name} ${root}`)
    .sort();
  return held.length > 0
    ? [
        finding(
          file.path,
          "uncounted-install",
          "The lockfile installs a test, example or website package (or the repository's own) under a name code already loads, so that code runs it unread.",
          JSON.stringify(held),
        ),
      ]
    : [];
};

/**
 * Every name a bun.lock (`text`) package's own manifest says it loads:
 * its dependencies, optional and peer dependencies, and optional peers. Bun
 * links an optional or unmet peer to a workspace package of that name, so a
 * new test package by such a name runs inside that dependency even though
 * no lockfile key held the name before.
 */
const namesDependenciesLoad = (text: string): Set<string> => {
  const packages = bunLock(text)?.packages;
  if (typeof packages !== "object" || packages === null) {
    return new Set();
  }
  return new Set(
    // An npm entry keeps its manifest at index 2, a file, git or tarball
    // one at index 1: read every object in the entry.
    (Object.values(packages) as unknown[])
      .flatMap((entry) => (Array.isArray(entry) ? (entry as unknown[]) : []))
      .flatMap((meta) => {
        if (typeof meta !== "object" || meta === null || Array.isArray(meta)) {
          return [];
        }
        const fields = meta as Record<string, unknown>;
        return [
          ...[
            "dependencies",
            "optionalDependencies",
            "peerDependencies",
            "devDependencies",
          ].flatMap((field) => {
            const names = fields[field];
            return typeof names === "object" && names !== null
              ? Object.keys(names)
              : [];
          }),
          ...(Array.isArray(fields.optionalPeers)
            ? fields.optionalPeers.filter(
                (name): name is string => typeof name === "string",
              )
            : []),
        ];
      }),
  );
};

/** The `source` of a crate from crates.io. */
const CRATES_IO = "registry+https://github.com/rust-lang/crates.io-index";

const cargoLock = z.looseObject({
  package: z
    .array(z.looseObject({ name: z.string(), source: z.string().optional() }))
    .optional(),
});

/**
 * Each crate a Cargo.lock builds from outside the workspace, whose own crates
 * have no `source`: by name from crates.io, and by name and source from
 * anywhere else. A git source ends in its commit, which can be any GitHub
 * serves through the repository, so each is held like a new one. A lockfile
 * that doesn't parse is one crate, its whole text.
 */
const cargoLockCrates = (text: string): Set<string> => {
  const lock = readCargoLock(text);
  return lock === undefined
    ? new Set([text])
    : new Set(
        (lock.package ?? []).flatMap(({ name, source }) => {
          if (source === undefined) {
            return [];
          } else {
            return [
              source === CRATES_IO ? name : JSON.stringify([name, source]),
            ];
          }
        }),
      );
};

const readCargoLock = (text: string): z.infer<typeof cargoLock> | undefined => {
  try {
    return cargoLock.safeParse(Bun.TOML.parse(text)).data;
  } catch {
    return undefined;
  }
};

/** `bun.lock` read as the JSONC it is, or `undefined` for text that isn't. */
const bunLock = (text: string): Record<string, unknown> | undefined => {
  try {
    const parsed: unknown = Bun.JSONC.parse(text);
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
};

/** A version npm serves by number: `1.2.3`, `1.2.3-beta.1`. */
const PLAIN_VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]*)?$/u;

/**
 * Each lockfile package that doesn't come from npm's registry at a plain
 * version, as `<install path> <name@spec> <registry>`: what `bun install
 * --frozen-lockfile` fetches from wherever its spec or registry says (a
 * tarball URL, `github:`, `git+`, `file:`, `link:`), under any name. A
 * workspace's own packages are the repository's code. A lockfile that
 * doesn't parse is one entry, its whole text.
 */
const bunLockSources = (text: string): Set<string> => {
  if (text === "") {
    return new Set();
  }
  const packages = lockPackages(text);
  if (packages === undefined) {
    return new Set([text]);
  }
  return new Set(
    packages.flatMap(({ path, registry, spec, version, workspace }) =>
      workspace ||
      (version !== undefined &&
        PLAIN_VERSION.test(version) &&
        (registry === undefined || registry === ""))
        ? []
        : [`${path} ${JSON.stringify(spec)} ${JSON.stringify(registry)}`],
    ),
  );
};

/**
 * Each lockfile package installed under a name that isn't its own
 * (`"react": ["other@1.0.0", …]`). The workspace's own are
 * `uncountedInstallFindings`' to read.
 */
const bunLockAliases = (text: string): Set<string> =>
  new Set(
    (lockPackages(text) ?? []).flatMap(({ name, path, workspace }) =>
      workspace || path === name || path.endsWith(`/${name}`)
        ? []
        : [`${path} ${name}`],
    ),
  );

/**
 * Flags a lockfile or package.json with an object holding the same key twice:
 * bun reads the first, the gate's parsers the last, so what the gate checks
 * would not be what bun installs. Text the scan can't finish is held too.
 */
const duplicateKeyFindings = (file: ChangedContent): Finding[] => {
  if (file.after === undefined) {
    return [];
  }
  let duplicated: boolean;
  try {
    duplicated = hasDuplicateKey(file.after);
  } catch {
    duplicated = true;
  }
  return duplicated
    ? [
        finding(
          file.path,
          "install-script",
          "It has the same key twice in one object, or a comment or single quote bun never writes, which bun and the gate may read differently.",
          new Bun.CryptoHasher("sha256").update(file.after).digest("hex"),
        ),
      ]
    : [];
};

/**
 * Flags a change to `patchedDependencies`, which has `bun install` apply a
 * patch file to a dependency's code (none is patched today).
 */
const patchedDependencyFindings = (
  file: ChangedContent,
  read: (text: string) => Record<string, unknown> | undefined,
): Finding[] => {
  const patched = (text: string | undefined) =>
    JSON.stringify(read(text ?? "{}")?.patchedDependencies ?? null);
  return patched(file.before) === patched(file.after)
    ? []
    : [
        finding(
          file.path,
          "install-script",
          "It changes which dependencies bun install patches, and with what.",
          JSON.stringify([patched(file.before), patched(file.after)]),
        ),
      ];
};

/**
 * The files `patchedDependencies` in `lock`, the root `bun.lock`, names: the
 * patches `bun install` applies, which change a dependency's code.
 */
export const patchFilesOf = (lock: string | undefined): string[] => {
  const patched = bunLock(lock ?? "")?.patchedDependencies;
  return typeof patched === "object" && patched !== null
    ? Object.values(patched)
        .filter((path): path is string => typeof path === "string")
        // As git spells it: `./patches/x.patch` and `patches//x.patch` are
        // `patches/x.patch`.
        .map((path) => posix.normalize(path))
    : [];
};

/**
 * Whether `path`, from `patchFilesOf`, names a file in the repository the
 * way git does: relative, and inside it. `../<checkout>/patches/x.patch` is
 * the same file to bun but never matches the path git reports a change to.
 */
const isPlainPatchPath = (path: string): boolean =>
  !path.startsWith("/") && !path.split("/").includes("..");

/**
 * Flags a change to a file `patchedDependencies` names. A patch named by a
 * path whose changes the gate can't see is held on every pull request until
 * the lockfile names it plainly.
 */
export const patchFileFindings = (
  paths: readonly string[],
  patchFiles: readonly string[],
): Finding[] => [
  ...paths
    .filter((path) => patchFiles.includes(path))
    // No subject: a signature covers the change to the patch.
    .map((path) => ({
      path,
      rule: "install-script",
      why: "bun install applies it to a dependency's code.",
    })),
  ...[...new Set(patchFiles.filter((path) => !isPlainPatchPath(path)))].map(
    (path) =>
      finding(
        "bun.lock",
        "install-script",
        "It names a patch bun install applies by an absolute path or one outside the repository, so the gate can't see changes to it.",
        path,
      ),
  ),
];

const packageJsonFindings = (file: ChangedContent): Finding[] => [
  ...duplicateKeyFindings(file),
  ...trustedFindings(file),
  ...libraryFindings(file, packageLibraries),
  ...patchedDependencyFindings(file, (text) => {
    try {
      return JSON.parse(text);
    } catch {
      return { patchedDependencies: text };
    }
  }),
];

/**
 * Packages whose code can't reach the network or start a program for whoever
 * calls them: types, and libraries read to do neither. Any other one new to a
 * package is held, since what the package does through it no policy counts.
 */
const HARMLESS_PACKAGES =
  /^(?:@types\/.+|@testing-library\/.+|@base-ui\/react|@cprussin\/(?:option-result|tsconfig)|@pandacss\/(?:dev|preset-base|preset-panda)|@phosphor-icons\/react|postcss|react|react-dom|typescript|zod)$/u;
/** Crates of the same kind, and those whose uses the Rust reader counts by name. */
const HARMLESS_CRATES =
  /^(?:base64|calloop|globset|libc|percent-encoding|png|schemars|serde|serde_json|sha2|tempfile|thiserror|tracing|zbus)$/u;

/** The tables of a package.json that let its code import a package. */
const DEPENDENCIES = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
];

const entriesOf = (value: unknown): [string, unknown][] =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.entries(value)
    : [];

/**
 * Each library a package.json (`text`) lets code import: a dependency by its
 * name, or, for one that names another package or place under that name
 * (`"react": "npm:other@1"`, a git or tarball address), by the whole entry, so
 * no name it goes by makes it harmless. The workspace's own packages have a
 * policy each. A catalog, override or resolution gives a name such a place
 * for every package, so those count too.
 */
const packageLibraries = (text: string): string[] => {
  const manifest = JSON.parse(text) as Record<string, unknown>;
  const workspaces = manifest.workspaces as Record<string, unknown> | undefined;
  const elsewhere = (value: unknown) =>
    typeof value !== "string" || /[:/]/u.test(value.replace(/^catalog:/u, ""));
  const walk = (value: unknown): [string, unknown][] =>
    entriesOf(value).flatMap(([name, inner]) =>
      typeof inner === "object" ? walk(inner) : [[name, inner]],
    );
  return [
    ...DEPENDENCIES.flatMap((table) => entriesOf(manifest[table]))
      .filter(([, version]) => !String(version).startsWith("workspace:"))
      .flatMap(([name, version]) => {
        if (elsewhere(version)) {
          return [`${name}: ${String(version)}`];
        } else {
          return HARMLESS_PACKAGES.test(name) ? [] : [name];
        }
      }),
    ...[
      manifest.catalog,
      manifest.catalogs,
      manifest.overrides,
      manifest.resolutions,
      workspaces?.catalog,
      workspaces?.catalogs,
    ]
      .flatMap(walk)
      .filter(([, version]) => elsewhere(version))
      .map(([name, version]) => `${name}: ${String(version)}`),
  ];
};

/** Each crate a Cargo.toml (`text`) lets code use, but the workspace's own, by path. */
const crateLibraries = (text: string): string[] => {
  const found: string[] = [];
  const walk = (value: unknown, table: string) => {
    for (const [key, inner] of entriesOf(value)) {
      if (!/dependencies$/u.test(table)) {
        walk(inner, key);
        continue;
      }
      const at = Object.fromEntries(entriesOf(inner));
      if ("git" in at || "registry" in at || "registry-index" in at) {
        found.push(`${key}: ${JSON.stringify(inner)}`);
      } else if (!("path" in at) && !HARMLESS_CRATES.test(key)) {
        found.push(key);
      }
    }
  };
  // Not the workspace's own list, which gives a crate to no package.
  const { workspace: _, ...manifest } = Bun.TOML.parse(text) as Record<
    string,
    unknown
  >;
  walk(manifest, "");
  return found;
};

/**
 * Holds a library new to a shipped package, even one the lockfile installs
 * already for another: what the package's code does through it (a request, a
 * program) shows in no line the use readers read, so in no policy.
 */
const libraryFindings = (
  file: ChangedContent,
  libraries: (text: string) => string[],
): Finding[] => {
  if (file.after === undefined || isUncounted(file.path)) {
    return [];
  }
  const before = new Set(
    file.before === undefined ? [] : libraries(file.before),
  );
  const added = [...new Set(libraries(file.after))]
    .filter((name) => !before.has(name))
    .sort();
  return added.length === 0
    ? []
    : [
        finding(
          file.path,
          "new-library",
          `Its code can now use ${added.join(", ")}. The policy doesn't count what code does through a library, such as a request or a program it starts.`,
          JSON.stringify(added),
        ),
      ];
};

const trustedFindings = (file: ChangedContent): Finding[] => {
  const before = packageJson.parse(JSON.parse(file.before ?? "{}"));
  const after = packageJson.parse(JSON.parse(file.after ?? "{}"));
  const changed =
    JSON.stringify(before.trustedDependencies) !==
    JSON.stringify(after.trustedDependencies);
  return changed
    ? [
        finding(
          file.path,
          "install-script",
          "It changes which dependencies may run scripts when installed.",
          JSON.stringify([
            before.trustedDependencies,
            after.trustedDependencies,
          ]),
        ),
      ]
    : [];
};

const cargoTomlFindings = (file: ChangedContent): Finding[] => {
  const crate = posix.dirname(file.path);
  const build = (text: string | undefined) => {
    const manifest = cargoToml.parse(Bun.TOML.parse(text ?? ""));
    return JSON.stringify([
      manifest.package?.build,
      manifest.lib,
      manifest.project,
      uncountedBinaries(crate, manifest.bin),
    ]);
  };
  const renamesBefore = cargoRenames(file.before);
  const renamesAfter = cargoRenames(file.after);
  const redirects = (text: string | undefined) => {
    const manifest = Bun.TOML.parse(text ?? "") as Record<string, unknown>;
    return JSON.stringify([manifest.patch, manifest.replace]);
  };
  return [
    ...(build(file.before) === build(file.after)
      ? []
      : [
          finding(
            file.path,
            "build-script",
            "It changes what runs at build time.",
            JSON.stringify([build(file.before), build(file.after)]),
          ),
        ]),
    ...(renamesBefore === renamesAfter
      ? []
      : [
          finding(
            file.path,
            "crate-rename",
            'It names a crate as another (`harmless = { package = "libc" }`), so the code readers take its paths for that name\'s.',
            JSON.stringify([renamesBefore, renamesAfter]),
          ),
        ]),
    ...(redirects(file.before) === redirects(file.after)
      ? []
      : [
          finding(
            file.path,
            "crate-rename",
            "It changes `[patch]` or `[replace]`, which build another crate's code (a path, a git repository) wherever that crate is used.",
            JSON.stringify([redirects(file.before), redirects(file.after)]),
          ),
        ]),
    ...libraryFindings(file, crateLibraries),
  ];
};

/**
 * Holds a new or changed Rust file outside a crate's `src/`, `tests/`,
 * `benches/` and `examples/`: there it is a build script by another name
 * (`package.build = "gen.rs"`) or a module a build script reads, which runs
 * at build time and can write code the crate compiles.
 */
const outsideSourceFindings = (file: ChangedContent): Finding[] =>
  file.after === undefined ||
  /(?:^|\/)(?:src|tests|benches|examples)\//u.test(file.path)
    ? []
    : [
        finding(
          file.path,
          "build-script",
          "A Rust file outside a crate's sources: a build script, or code one reads, which runs at build time and can write code the crate compiles.",
          new Bun.CryptoHasher("sha256").update(file.after).digest("hex"),
        ),
      ];

/**
 * Each `[[bin]]` of the crate at `crate` built from a file whose uses count
 * for nothing (`tests/bin/x.rs`), as `name=path`, sorted: a binary that
 * ships from there would run code no policy reads. A path that isn't a plain
 * string counts too.
 */
const uncountedBinaries = (crate: string, bins: unknown): string[] =>
  (Array.isArray(bins) ? (bins as unknown[]) : [])
    .flatMap((bin) => {
      const { name, path } =
        typeof bin === "object" && bin !== null
          ? (bin as { name?: unknown; path?: unknown })
          : {};
      if (path === undefined) {
        // cargo's own place for it: `src/bin/<name>.rs` or `src/main.rs`.
        return [];
      }
      return typeof path !== "string" ||
        path.startsWith("/") ||
        posix.normalize(posix.join(crate, path)).startsWith("../") ||
        isUncounted(posix.normalize(posix.join(crate, path)))
        ? [`${String(name)}=${String(path)}`]
        : [];
    })
    .sort();

/**
 * Each dependency a manifest renames, in any dependency table (a target's
 * and the workspace's too), as `local=package`, sorted.
 */
const cargoRenames = (text: string | undefined): string => {
  const renames: string[] = [];
  const walk = (value: unknown, path: readonly string[]) => {
    if (typeof value !== "object" || value === null) {
      return;
    }
    for (const [key, inner] of Object.entries(value)) {
      if (
        /dependencies$/u.test(path.at(-1) ?? "") &&
        typeof inner === "object" &&
        inner !== null &&
        "package" in inner
      ) {
        renames.push(`${key}=${String(inner.package)}`);
      } else {
        walk(inner, [...path, key]);
      }
    }
  };
  walk(Bun.TOML.parse(text ?? ""), []);
  return JSON.stringify(renames.sort());
};

// Nix fetches what `locked` names, not `original`: a new revision can be any
// commit GitHub serves through the repository, a fork's among them, so each
// is held like a new source.
const flakeLockFindings = (file: ChangedContent): Finding[] => {
  const origins = (text: string | undefined) =>
    new Map(
      Object.entries(
        flakeLock.parse(JSON.parse(text ?? '{"nodes":{}}')).nodes,
      ).map(([name, { locked, original }]) => [
        name,
        JSON.stringify({ locked, original }),
      ]),
    );
  const before = origins(file.before);
  const moved = [...origins(file.after)]
    .filter(([name, origin]) => before.get(name) !== origin)
    .sort();
  return moved.length > 0
    ? [
        finding(
          file.path,
          "flake-input",
          "A flake input that is new, comes from somewhere else or is locked to another revision.",
          JSON.stringify(moved),
        ),
      ]
    : [];
};

/**
 * A URL is new when the file had none with the same host and first two path
 * segments. In a file with a fetcher, any change to the repository, revision
 * or package it names is new too: GitHub serves a fork's commits through the
 * repository.
 */
const nixFindings = (file: ChangedContent): Finding[] => {
  const before = file.before ?? "";
  const after = file.after ?? "";
  const places = (text: string) =>
    new Set([...text.matchAll(NIX_URL)].map(([, place]) => `${place}`));
  const known = places(before);
  const fetches = (text: string): string[] => text.match(NIX_FETCHES) ?? [];
  const named = (text: string): string[] =>
    fetches(text).length === 0 ? [] : namedLines(text);
  const fresh = [...places(after)].filter((place) => !known.has(place)).sort();
  // Counted, so a second use of a fetcher is one more.
  const left = fetches(before);
  const fetchers = fetches(after)
    .filter((fetcher) => {
      const at = left.indexOf(fetcher);
      if (at === -1) {
        return true;
      } else {
        left.splice(at, 1);
        return false;
      }
    })
    .sort();
  const names = named(after);
  const renamed =
    names.length > 0 && JSON.stringify(names) !== JSON.stringify(named(before));
  return fresh.length > 0 || fetchers.length > 0 || renamed
    ? [
        finding(
          file.path,
          "nix-fetch",
          "It downloads from a new place at build time.",
          JSON.stringify([fresh, fetchers, renamed ? names : []]),
        ),
      ]
    : [];
};

/** What a line sets or inherits, up to the `;` that may end it, not a comment's. */
const NIX_SET = /^((?:(?!\/\*)[^#])*;)[\s})\]]*(?:#.*|\/\*.*\*\/)?$/u;

/** Whose `;` comes before the value, not after it. */
const NIX_PREFIX = /\b(?:with|assert)\b/u;

const NIX_OPENS = /[{([]|\blet\b/gu;
const NIX_CLOSES = /[})\]]|\bin\b/gu;
/** Strings and comments, whose brackets and words open and close nothing. */
const NIX_TEXT =
  /"(?:[^"\\]|\\.)*(?:"|$)|''(?:.*?''|.*)|#.*|\/\*(?:.*?\*\/|.*)/gu;
const opened = (text: string): number => {
  const code = text.replace(NIX_TEXT, "");
  return (
    (code.match(NIX_OPENS)?.length ?? 0) - (code.match(NIX_CLOSES)?.length ?? 0)
  );
};

/**
 * Each line of Nix `text` that sets or inherits what a fetcher fetches, with
 * those after it up to its end: a `;` with no bracket or `let` left open.
 * Whole lines, so a comment's differ from code's. Where it's unclear, it
 * reads on.
 */
const namedLines = (text: string): string[] => {
  const found: string[] = [];
  // The brackets left open by what is being read, or `undefined` between.
  let depth: number | undefined;
  for (const line of text.split("\n").map((each) => each.trim())) {
    const named = line.search(NIX_NAMED);
    const starts = named === -1 ? line.search(/\binherit\b/u) : named;
    const from = depth === undefined ? starts : 0;
    if (from !== -1) {
      const rest = line.slice(from);
      const set = NIX_SET.exec(rest)?.[1];
      const ends =
        set !== undefined &&
        !NIX_PREFIX.test(set) &&
        (depth ?? 0) + opened(set) <= 0;
      if (depth !== undefined || named !== -1 || !ends) {
        found.push(line);
      }
      depth = ends ? undefined : (depth ?? 0) + opened(rest);
    }
  }
  return found;
};

const finding = (
  path: string,
  rule: string,
  why: string,
  subject: string,
): Finding => ({ path, rule, subject, why });
