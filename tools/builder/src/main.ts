#!/usr/bin/env bun
// `domicile-builder (--entry <file> | --package <spec> --pins <dir> | --evaluate <config>)
// --domicile <install> --cache <dir> --confine <domicile-confine>`
// `domicile-builder (--update <spec> | --updates) --pins <dir>
// --domicile <install> --cache <dir> --confine <domicile-confine>`
// `domicile-builder --serve <file> --socket <path> --domicile <install>
// --cache <dir> --confine <domicile-confine>`
//
// Builds an entry or package into a shell module, evaluates a config module
// into the compositor's JSON, or serves an entry with hot module replacement
// until stopped. Or updates a package it built before, once `accept` comes on
// stdin, or lists the updates there are. `--min-release-age <days>` skips
// packages published more recently than that. Reports each step on stdout as a JSON line.
//
// Only a JSON object with a `step` field is a step. Other stdout output, such
// as a tool's warnings, is the build log, which `domicile` shows as is.
//
// This process runs none of the shell's code. What does run it, and what
// installs its packages, runs in a box: this program again with `--confined`
// in place of `--confine` and `--cache`, or `bun`.

// First: before any module makes a schema.
import "./zod-without-eval";

import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { z } from "zod";

import { checkFiles } from "./check-files";
import { confined } from "./confined";
import {
  BUILT,
  buildConfined,
  EVALUATED,
  EXPORTS_SHELL,
  evaluateConfined,
  FOUND,
  MODULE,
  serveConfined,
} from "./confined-steps";
import { DEV_MODULE } from "./dev-module";
import { reasonFor } from "./failure";
import { foundIn, keyWith, listOf, readBy } from "./found-files";
import type { FindFile, ReadFile } from "./graph";
import { importGraph, mergedGraph } from "./graph";
import { holdsHome } from "./home";
import type { Install, Project } from "./install-packages";
import { HOISTED, runBun } from "./install-packages";
import { onceItReads } from "./once-it-reads";
import type { ListedSite } from "./package";
import {
  installedName,
  nameOf,
  noModule,
  originsOf,
  permissionsOf,
  prebuiltOf,
  reasonsOf,
  sitesOf,
  unpublished,
} from "./package";
import type { Shells } from "./pinned-package";
import { withPinnedPackage } from "./pinned-package";
import type { ShellPackage } from "./progress";
import { Step, say } from "./progress";
import {
  cacheKey,
  checkInstalls,
  listedPackages,
  manganeseIn,
  missingPackages,
  namesPackage,
  projectOf,
  settingsOf,
  specOf,
  toolOutputsOf,
  uninstalledPackages,
  viteConfigOf,
} from "./project";
import { manifestOf, readFile } from "./project-files";
import type { Publisher } from "./publisher";
import type { Reach } from "./reach";
import {
  buildReach,
  isInside,
  packageGround,
  Sockets,
  userGround,
} from "./reach";
import { sweepScratch, withScratch } from "./scratch";
import { listUpdates, updateShell } from "./shell-update";
import { variables } from "./variables";

/** A shell's entry read, with what its build may reach. */
type Prepared = Project & {
  readonly entry: string;
  readonly files: ReadonlyMap<string, string>;
  /** Every package the entry's files import. */
  readonly packages: ReadonlySet<string>;
  /** The directory the shell's own `package.json` is in. */
  readonly root: string;
};

/** The package a user runs, as they name it, and who published it. */
type PackageSource = Pick<ShellPackage, "publisher" | "spec">;

/** Pass on a confined step's output. */
const RELAY = {
  error: (line: string): void => {
    process.stderr.write(`${line}\n`);
  },
  log: (line: string): void => {
    process.stdout.write(`${line}\n`);
  },
};

/** What the `package.json` in `project` lets its shell do. */
const allowedIn = (project: string) => {
  const text = readFile(path.join(project, "package.json")) ?? "{}";
  return {
    name: nameOf(text),
    origins: originsOf(text),
    permissions: permissionsOf(text),
    reasons: reasonsOf(text),
    sites: sitesOf(text),
  };
};

/**
 * What the shell `prepared` read may do, as its step says it: what its project
 * lists, and manganese's own when it runs manganese. A project with no list of
 * permissions still has none.
 *
 * `from` is the package the user ran, if it is one.
 */
const allowedFor = (
  { entry, packages, root }: Prepared,
  domicile: string,
  from: PackageSource = { spec: specOf(entry, root, manifestOf(root)) },
) => {
  const own = allowedIn(root);
  const manganese = packages.has("@domicile-desktop/manganese")
    ? allowedIn(manganeseIn(domicile))
    : { origins: [], permissions: [], sites: [] };
  return {
    origins: union(own.origins, manganese.origins),
    shell: {
      name: own.name,
      permissions:
        own.permissions === undefined
          ? undefined
          : union(own.permissions, manganese.permissions ?? []),
      reasons: own.reasons,
      sites: bySite([...own.sites, ...manganese.sites]),
      ...from,
    },
  };
};

/** `listed` with each website once. */
const bySite = (listed: readonly ListedSite[]): readonly ListedSite[] =>
  [...Map.groupBy(listed, ({ site }) => site)].map(([site, same]) => ({
    reason: same.find(({ reason }) => reason !== undefined)?.reason,
    site,
  }));

const union = (
  some: readonly string[],
  more: readonly string[],
): readonly string[] => [...new Set([...some, ...more])];

/**
 * Read the import graphs of the entry and its project's vite config, and add
 * any packages the project lacks. Builds and evaluations both start here.
 *
 * @param installed - The project under the cache that holds the entry, for
 *   an installed package's.
 */
const prepared = async (
  entry: string,
  install: Install,
  installed?: string,
  readShell: ReadFile = readFile,
  find?: FindFile,
): Promise<Prepared> => {
  say(Step.Resolving());
  const root = projectOf(entry, existsSync, holdsHome);
  if (holdsHome(root)) {
    throw new Error(
      `domicile-builder: ${entry} is in ${root}, and a build may read all of its shell's directory. Move it to a directory of its own.`,
    );
  }
  const config = viteConfigOf(root, existsSync);
  const manifest = manifestOf(root, readShell);
  const read: ReadFile =
    manifest?.domicile?.outside === false
      ? (file) => (isInside(root, file) ? readShell(file) : undefined)
      : readShell;
  const outputs = toolOutput(root);
  const isOutput = (file: string): boolean =>
    outputs.some((output) => isInside(output, realpathSync(file)));
  const { files, packages } = mergedGraph(
    [entry, ...(config === undefined ? [] : [config])].map((file) =>
      importGraph(file, read, isOutput, root, find),
    ),
  );
  const missing =
    installed === undefined
      ? missingPackages(packages, manifest)
      : uninstalledPackages(packages, root, manifest, existsSync);
  checkInstalls(missing, manifest);
  if (installed === undefined) {
    const ground = userGround(root, files, manifest, {
      exists: existsSync,
      holdsHome,
      isOutput,
      manifestIn: manifestOf,
      real: realpathSync,
    });
    const shell = { entry, files, ground, packages, project: root, root };
    await add(shell, install, missing);
    return shell;
  } else {
    const ground = packageGround(installed, existsSync);
    const shell = { entry, files, ground, packages, project: installed, root };
    // Beside the package, whose own project is its author's to configure.
    await add(shell, install, missing, ["--dev", ...HOISTED]);
    return shell;
  }
};

/** Add `packages`, if any, to `read`'s project. */
const add = async (
  read: Prepared,
  install: Install,
  packages: readonly string[],
  options: readonly string[] = [],
): Promise<void> => {
  if (packages.length > 0) {
    say(Step.Installing(packages));
    await runBun(read, install, [
      "add",
      "--ignore-scripts",
      ...options,
      "--",
      ...packages,
    ]);
  }
};

/**
 * The cache key for what `prepared` read. An installed package's files are
 * named from its project, so it stays built when an update moves it there.
 */
const keyOf = ({ files, project, root }: Prepared, domicile: string): string =>
  cacheKey(
    new Map(
      [
        ...files,
        ...settingsOf(root, readdirSync(root)).map(
          (file) => [file, readFile(file) ?? ""] as const,
        ),
        ...assetsOf(root),
      ].map(([file, text]) => [
        project === root ? file : path.relative(project, file),
        text,
      ]),
    ),
    readFile(path.join(project, "bun.lock")) ?? "",
    domicile,
    readFile(versionFileOf(domicile)) ?? "",
  );

/** The files of `project` that a build copies as they are, with their bytes. */
const assetsOf = (project: string): readonly (readonly [string, string])[] => {
  const assets = path.join(project, "public");
  return existsSync(assets)
    ? readdirSync(assets, { encoding: "utf8", recursive: true })
        .map((name) => path.join(assets, name))
        .filter((file) => statSync(file).isFile())
        // A character for each byte, so any change to one reads as a change.
        .map((file) => [file, readFileSync(file, "latin1")])
    : [];
};

/**
 * What names the commit an install was built from, beside its workspace
 * (`distro/stage.sh`). A checkout has none.
 */
const versionFileOf = (domicile: string): string =>
  path.join(domicile, "..", "version");

/**
 * Install the dependencies the user's project lists, if any. An installed
 * package's came with it.
 */
const installDependencies = async (
  read: Prepared,
  install: Install,
): Promise<void> => {
  if (
    read.root === read.project &&
    listedPackages(manifestOf(read.project)).size > 0
  ) {
    await runBun(read, install, [
      "install",
      "--ignore-scripts",
      "--frozen-lockfile",
    ]);
  }
};

/**
 * What this program's step that runs `read`'s code may reach, writing in
 * `scratch` and `write`.
 */
const reachOf = (
  { ground, root }: Prepared,
  { domicile }: Install,
  scratch: string,
  write: readonly string[] = [],
): Reach =>
  buildReach(
    {
      bun: process.execPath,
      domicile,
      ground,
      scratch,
      write: [...write, ...toolOutput(root)],
    },
    variables,
  );

/** Make the directories the project's own tools write, and name them. */
const toolOutput = (root: string): readonly string[] =>
  toolOutputsOf(root, existsSync).map(({ directory, within }) => {
    mkdirSync(directory, { recursive: true });
    const real = realpathSync(directory);
    // Not a link, even to elsewhere in the project: the build writes there.
    if (real === path.join(realpathSync(within), path.basename(directory))) {
      return real;
    } else {
      throw new Error(
        `domicile-builder: ${directory} is a link to ${real}, and a build writes there. Make it a directory.`,
      );
    }
  });

/** Keeps bun from what a directory's own files say to load or set. */
const PLAIN_BUN = [
  "--config=/dev/null",
  "--no-env-file",
  "--tsconfig-override=/dev/null",
];

/** This program's command line for a step that runs a shell's code. */
const stepCommand = (
  step: "--entry" | "--evaluate" | "--serve",
  { entry }: Prepared,
  { domicile }: Install,
  scratch: string,
  options: readonly string[] = [],
): readonly string[] => [
  process.execPath,
  ...PLAIN_BUN,
  process.argv[1] ?? "",
  step,
  entry,
  "--domicile",
  domicile,
  "--confined",
  scratch,
  ...options,
];

/** Run a step that ends in a box, writing in `scratch`. */
const runStep = (
  step: "--entry" | "--evaluate",
  read: Prepared,
  install: Install,
  scratch: string,
): Promise<void> =>
  confined(
    {
      command: stepCommand(step, read, install, scratch),
      confine: install.confine,
      cwd: read.root,
      reach: reachOf(read, install, scratch),
    },
    RELAY,
  ).done;

/** Where the files the last build of the project keyed `key` found are listed. */
const listFor = (cache: string, key: string): string =>
  path.join(cache, "found", `${key}.json`);

/** Where the cache has a build of `read` as its files are now, if it has one. */
const cachedBuild = (
  cache: string,
  key: string,
  { project }: Prepared,
): string | undefined => {
  const list = readFile(listFor(cache, key));
  if (list === undefined) {
    return undefined;
  } else {
    const built = path.join(
      cache,
      keyWith(key, foundIn(list, project), project),
    );
    return readFile(path.join(built, MODULE)) === undefined ? undefined : built;
  }
};

/**
 * Build `read`, whose project is keyed `key`, in a scratch directory, and move
 * it to its place in the cache once it is whole: a build that fails or is
 * killed partway is never taken for a cached one, and two at once never write
 * over each other. Returns that place.
 */
const buildInto = (
  key: string,
  read: Prepared,
  install: Install,
): Promise<string> =>
  withScratch(install.cache, async (scratch) => {
    await runStep("--entry", read, install, scratch);
    const made = path.join(scratch, BUILT);
    const list = path.join(scratch, FOUND);
    checkFiles(made);
    checkFiles(list);
    const known = new Set([...read.files.keys()].map((f) => realpathSync(f)));
    const found = new Map(
      [...readBy(readFileSync(list, "utf8"))].filter(
        ([file]) => !known.has(file),
      ),
    );
    const root = path.join(install.cache, keyWith(key, found, read.project));
    writeFileSync(list, listOf(found, read.project));
    mkdirSync(path.dirname(listFor(install.cache, key)), { recursive: true });
    renameSync(list, listFor(install.cache, key));
    // Another build of the same files may have finished first.
    if (readFile(path.join(root, MODULE)) === undefined) {
      rmSync(root, { force: true, recursive: true });
      renameSync(made, root);
    }
    return root;
  });

/**
 * Build `entry`, the shell of the package the user ran, `from`, if any,
 * unless it is built already, and return the step to say.
 */
const build = async (
  entry: string,
  install: Install,
  installed?: string,
  from?: PackageSource,
): Promise<Step> => {
  const read = await prepared(entry, install, installed);
  const key = keyOf(read, install.domicile);
  const cached = cachedBuild(install.cache, key, read);
  if (cached === undefined) {
    await installDependencies(read, install);
    say(Step.Bundling());
  }
  return Step.Built({
    cached: cached !== undefined,
    module: MODULE,
    root: cached ?? (await buildInto(key, read, install)),
    ...allowedFor(read, install.domicile, from),
  });
};

/**
 * What {@link prepared} reads of `entry`, once it can. A mistake in the shell is
 * logged, and an edit reads it again.
 */
const preparedOnceFixed = async (
  entry: string,
  install: Install,
): Promise<Prepared> => {
  const stop = () => process.exit(0);
  process.once("SIGTERM", stop);
  const read = await onceItReads(
    (file) => prepared(entry, install, undefined, file),
    readFile,
    (why) => {
      process.stdout.write(
        `${why}\nWaiting for an edit to fix it, then the shell loads.\n`,
      );
    },
  );
  process.off("SIGTERM", stop);
  return read;
};

/**
 * Serve `entry` on `socket` with hot module replacement until the process is
 * stopped. Vite's dependency cache is kept per project under the cache.
 */
const serveEntry = async (
  entry: string,
  socket: string,
  install: Install,
): Promise<void> => {
  const read = await preparedOnceFixed(entry, install);
  await installDependencies(read, install);
  const modules = path.join(
    install.cache,
    "dev",
    createHash("sha256").update(read.project).digest("hex").slice(0, 16),
  );
  mkdirSync(modules, { recursive: true });
  // The server makes its socket in a directory of its own, since it may
  // write nothing beside `socket`. Moved, it still answers.
  const making = mkdtempSync(`${socket}-`);
  try {
    await withScratch(install.cache, async (scratch) => {
      const running = confined(
        {
          command: stepCommand("--serve", read, install, scratch, [
            "--socket",
            path.join(making, "s"),
            "--cache",
            modules,
          ]),
          confine: install.confine,
          cwd: read.root,
          reach: {
            ...reachOf(read, install, scratch, [modules, making]),
            sockets: Sockets.Listening,
          },
        },
        {
          ...RELAY,
          serving: () => {
            renameSync(path.join(making, "s"), socket);
            // Only this user may ask the server for the shell's sources.
            chmodSync(socket, 0o600);
            say(
              Step.Serving({
                module: DEV_MODULE,
                socket,
                ...allowedFor(read, install.domicile),
              }),
            );
          },
        },
      );
      process.once("SIGINT", running.stop);
      process.once("SIGTERM", running.stop);
      await running.done;
    });
  } finally {
    rmSync(making, { force: true, recursive: true });
    rmSync(socket, { force: true });
  }
};

/** Evaluate the config module `config` into the JSON the compositor reads. */
const evaluateConfig = async (
  config: string,
  install: Install,
): Promise<void> => {
  const read = await prepared(
    config,
    install,
    undefined,
    readFile,
    aliasedFile,
  );
  const key = path.join(
    install.cache,
    "configs",
    keyOf(read, install.domicile),
  );
  const out = `${key}.json`;
  // Whether the config exports a `Shell`, kept for the next evaluation.
  const exportsShell = `${key}.shell`;
  const cached = readFile(exportsShell);
  if (cached === undefined || readFile(out) === undefined) {
    await installDependencies(read, install);
    mkdirSync(path.dirname(out), { recursive: true });
    await withScratch(install.cache, async (scratch) => {
      await runStep("--evaluate", read, install, scratch);
      for (const [left, kept] of [
        [EVALUATED, out],
        [EXPORTS_SHELL, exportsShell],
      ] as const) {
        const made = path.join(scratch, left);
        checkFiles(made);
        renameSync(made, kept);
      }
    });
    say(Step.Evaluated(out, readFile(exportsShell) === "true", false));
  } else {
    say(Step.Evaluated(out, cached === "true", true));
  }
};

/**
 * The file Bun resolves `specifier` to from `directory`, if it can't name a
 * package: `.`, or an alias in `tsconfig.json` or `package.json`. A file in
 * `node_modules` is left out, as the lockfile covers it.
 */
const aliasedFile: FindFile = (specifier, directory) => {
  const file = namesPackage(specifier)
    ? undefined
    : resolvedFrom(directory, specifier);
  // Bun resolves a built-in module, such as `node:fs`, to its name.
  return file === undefined ||
    !path.isAbsolute(file) ||
    file.includes("/node_modules/")
    ? undefined
    : file;
};

/** What `specifier` resolves to, or `undefined` if nothing. */
const resolvedFrom = (
  directory: string,
  specifier: string,
): string | undefined => {
  try {
    return Bun.resolveSync(specifier, directory);
  } catch (error) {
    // The bundler says so, if it doesn't resolve it either.
    if (error instanceof Error && error.name === "ResolveMessage") {
      return undefined;
    } else {
      throw error;
    }
  }
};

/** The entry of the package `name` installed in `project`. */
const entryOf = (name: string, project: string): string => {
  try {
    return Bun.resolveSync(name, project);
  } catch (cause) {
    throw new Error(noModule(name), { cause });
  }
};

/**
 * Use the prebuilt module of the package in `project`, or build its entry. The
 * user ran it as `spec`.
 */
const buildInstalled = async (
  project: string,
  install: Install,
  spec: string,
  publisher: Publisher | undefined,
): Promise<Step> => {
  const name = installedName(manifestOf(project) ?? {});
  const installed = path.join(project, "node_modules", name);
  const prebuilt = prebuiltOf(
    readFile(path.join(installed, "package.json")) ?? "{}",
  );
  if (prebuilt === undefined) {
    return await build(
      realInside(project, entryOf(name, project)),
      install,
      realpathSync(project),
      { publisher, spec },
    );
  } else {
    const published = path.join(installed, prebuilt);
    if (readFile(published) === undefined) {
      throw new Error(unpublished(name, prebuilt));
    }
    const module = realInside(project, published);
    const {
      name: called,
      origins,
      permissions,
      reasons,
      sites,
    } = allowedIn(installed);
    return Step.Built({
      cached: true,
      module: path.basename(module),
      origins,
      root: await keptPrebuilt(project, module, install),
      shell: { name: called, permissions, publisher, reasons, sites, spec },
    });
  }
};

/**
 * Copy the directory of a package's prebuilt `module` to a place in the cache
 * for its version, unless it is there, and return that place. A running
 * desktop serves it from there after an update replaces the project.
 */
const keptPrebuilt = async (
  project: string,
  module: string,
  install: Install,
): Promise<string> => {
  const key = createHash("sha256")
    .update(path.relative(realpathSync(project), module))
    .update("\0")
    .update(readFile(path.join(project, "bun.lock")) ?? "")
    .digest("hex");
  const root = path.join(install.cache, key);
  if (!existsSync(root)) {
    await withScratch(install.cache, (scratch) => {
      const made = path.join(scratch, BUILT);
      cpSync(path.dirname(module), made, {
        recursive: true,
        verbatimSymlinks: true,
      });
      // Another run may have finished first.
      if (!existsSync(root)) {
        renameSync(made, root);
      }
      return Promise.resolve();
    });
  }
  return root;
};

/**
 * `file` with its links followed. Throws if they lead out of `project`, which
 * a package's own files never should.
 */
const realInside = (project: string, file: string): string => {
  const real = realpathSync(file);
  if (isInside(realpathSync(project), real)) {
    return real;
  } else {
    throw new Error(
      `domicile-builder: ${file} is ${real}, outside ${project} which should hold it`,
    );
  }
};

const { values } = parseArgs({
  options: {
    cache: { type: "string" },
    confine: { type: "string" },
    confined: { type: "string" },
    domicile: { type: "string" },
    entry: { type: "string" },
    evaluate: { type: "string" },
    "min-release-age": { type: "string" },
    package: { type: "string" },
    pins: { type: "string" },
    serve: { type: "string" },
    socket: { type: "string" },
    update: { type: "string" },
    updates: { type: "boolean" },
  },
});

/** An argument's path, or `undefined` if it wasn't given. */
const pathOf = (argument: string | undefined): string | undefined =>
  argument === undefined ? undefined : path.resolve(argument);

const cache = pathOf(values.cache);
const confine = pathOf(values.confine);
const scratch = pathOf(values.confined);
const domicile = pathOf(values.domicile);
const entry = pathOf(values.entry);
const config = pathOf(values.evaluate);
const pins = pathOf(values.pins);
const spec = values.package;
const served = pathOf(values.serve);
const socket = pathOf(values.socket);

const updated = values.update;
const wait = z.coerce
  .number()
  .int()
  .nonnegative()
  .optional()
  .parse(values["min-release-age"]);

/** Start what the arguments ask for, or `undefined` if they are invalid. */
const asked = (): Promise<void> | undefined => {
  const asking = [entry, spec, config, served, updated, values.updates].filter(
    (one) => one !== undefined,
  );
  if (
    domicile === undefined ||
    asking.length !== 1 ||
    (served === undefined) !== (socket === undefined)
  ) {
    return undefined;
  } else if (scratch !== undefined) {
    return askedConfined(domicile, scratch);
  } else if (cache === undefined || confine === undefined) {
    return undefined;
  } else {
    return askedOf({ cache, confine, domicile });
  }
};

/** Start what the user asks for, running none of the shell's code here. */
const askedOf = (install: Install): Promise<void> | undefined => {
  sweepScratch(install.cache);
  if (served !== undefined && socket !== undefined) {
    return serveEntry(served, socket, install);
  } else if (config !== undefined) {
    return evaluateConfig(config, install);
  } else if (entry !== undefined) {
    return build(entry, install).then(say);
  } else if (pins === undefined) {
    return undefined;
  } else {
    return askedOfShells({ install, pins, wait });
  }
};

/** Start what the user asks of the shells that are installed as packages. */
const askedOfShells = (shells: Shells): Promise<void> => {
  if (spec !== undefined) {
    say(Step.Resolving());
    return withPinnedPackage(spec, shells, (project, install, publisher) =>
      buildInstalled(project, install, spec, publisher),
    ).then(say);
  } else if (updated === undefined) {
    say(Step.Looking());
    return listUpdates(shells);
  } else {
    outliveTheTerminal();
    say(Step.Looking());
    return updateShell(updated, shells, buildInstalled, isAccepted);
  }
};

/**
 * Go on after Ctrl-C and a closed terminal, to clean up. They stop `domicile`,
 * which ends stdin, and a confined step, which fails this one.
 */
const outliveTheTerminal = (): void => {
  for (const signal of ["SIGINT", "SIGHUP"] as const) {
    process.on(signal, () => undefined);
  }
};

/** Whether what comes on stdin, up to its end, agrees to an update. */
const isAccepted = async (): Promise<boolean> =>
  (await Bun.stdin.text()).trim() === "accept";

/** Start a step that runs the shell's code, in the box this was started in. */
const askedConfined = (
  domicile: string,
  scratch: string,
): Promise<void> | undefined => {
  if (served !== undefined && socket !== undefined && cache !== undefined) {
    return serveConfined(served, socket, domicile, cache);
  } else if (config !== undefined) {
    return evaluateConfined(config, domicile, scratch);
  } else if (entry === undefined) {
    return undefined;
  } else {
    return buildConfined(entry, domicile, scratch);
  }
};

const building = asked();
if (building === undefined) {
  say(
    Step.Failed(
      "usage: domicile-builder (--entry <file> | --package <spec> --pins <dir> | --update <spec> --pins <dir> | --updates --pins <dir> | --evaluate <config> | --serve <file> --socket <path>) --domicile <install> --cache <dir> --confine <domicile-confine>",
    ),
  );
  process.exit(2);
}
// Not awaited at the top level, which the sandbox's compartments can't run.
building.catch((failure: unknown) => {
  say(Step.Failed(reasonFor(failure)));
  process.exit(1);
});
