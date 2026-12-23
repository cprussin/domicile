#!/usr/bin/env bun
// `domicile-builder (--entry <file> | --package <spec> | --evaluate <config>)
// --domicile <install> --cache <dir>`
// `domicile-builder --serve <file> --socket <path> --domicile <install>
// --cache <dir>`
//
// Builds an entry or package into a shell module, evaluates a config module
// into the compositor's JSON, or serves an entry with hot module replacement
// until stopped. Reports each step on stdout as a JSON line.
//
// Only a JSON object with a `step` field is a step. Other stdout output, such
// as a tool's warnings, is the build log, which `domicile` shows as is.

// First: before any module makes a schema.
import "./zod-without-eval";

import { createHash } from "node:crypto";
import {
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

import { reasonFor } from "./failure";
import { foundIn, keyWith, listOf } from "./found-files";
import type { FindFile, ReadFile } from "./graph";
import { importGraph, mergedGraph } from "./graph";
import { onceItReads } from "./once-it-reads";
import {
  installedName,
  nameOf,
  noModule,
  originsOf,
  packageProject,
  permissionsOf,
  prebuiltOf,
  reasonsOf,
  unpublished,
} from "./package";
import { line, Step } from "./progress";
import type { Manifest } from "./project";
import {
  cacheKey,
  checkInstalls,
  listedPackages,
  manganeseIn,
  missingPackages,
  namesPackage,
  parseManifest,
  projectOf,
  settingsOf,
  specOf,
  uninstalledPackages,
  viteConfigOf,
} from "./project";

/** The built module's file name in its output directory. */
const MODULE = "shell.js";

/** The shell's declared options, beside the module, for the Settings app. */
const OPTIONS = "options.json";

const say = (step: Step): void => {
  process.stdout.write(`${line(step)}\n`);
};

/** A file's text, or `undefined` if there is no file. */
const readFile = (file: string): string | undefined =>
  existsSync(file) && statSync(file).isFile()
    ? readFileSync(file, "utf8")
    : undefined;

/** Run bun with `args` in `cwd`; throw with its stderr if it fails. */
const runBun = (cwd: string, args: readonly string[]): void => {
  const ran = Bun.spawnSync([process.execPath, ...args], {
    cwd,
    stderr: "pipe",
    stdout: "pipe",
  });
  if (ran.exitCode !== 0) {
    throw new Error(
      `domicile-builder: \`bun ${args.join(" ")}\` in ${cwd} failed:\n${ran.stderr.toString()}`,
    );
  }
};

/** The project's `package.json`, or `undefined` if it has none. */
const manifestOf = (
  project: string,
  read: ReadFile = readFile,
): Manifest | undefined => {
  const text = read(path.join(project, "package.json"));
  return text === undefined ? undefined : parseManifest(text);
};

/** What the `package.json` in `project` lets its shell do. */
const allowedIn = (project: string) => {
  const text = readFile(path.join(project, "package.json")) ?? "{}";
  return {
    name: nameOf(text),
    origins: originsOf(text),
    permissions: permissionsOf(text),
    reasons: reasonsOf(text),
  };
};

/**
 * What the shell `prepared` read may do, as its step says it: what its project
 * lists, and manganese's own when it runs manganese. A project with no list of
 * permissions still has none.
 *
 * `spec` is the package the user ran, if it is one.
 */
const allowedFor = (
  {
    entry,
    graph,
    project,
  }: { entry: string } & Pick<ReturnType<typeof prepared>, "graph" | "project">,
  domicile: string,
  spec: string = specOf(entry, project, manifestOf(project)),
) => {
  const own = allowedIn(project);
  const manganese = graph.packages.has("@domicile-desktop/manganese")
    ? allowedIn(manganeseIn(domicile))
    : { origins: [], permissions: [] };
  return {
    origins: union(own.origins, manganese.origins),
    shell: {
      name: own.name,
      permissions:
        own.permissions === undefined
          ? undefined
          : union(own.permissions, manganese.permissions ?? []),
      reasons: own.reasons,
      spec,
    },
  };
};

const union = (
  some: readonly string[],
  more: readonly string[],
): readonly string[] => [...new Set([...some, ...more])];

/**
 * Read the import graphs of the entry and its project's vite config, and add
 * any packages the project lacks. Builds and evaluations both start here.
 *
 * A package's packages are in `installer`, the project that installs it. Its
 * own `package.json` also lists what only its author needs.
 */
const prepared = (
  entry: string,
  installer?: string,
  read: ReadFile = readFile,
  find?: FindFile,
) => {
  say(Step.Resolving());
  const project = projectOf(entry, existsSync);
  const config = viteConfigOf(project, existsSync);
  const graph = mergedGraph(
    [entry, ...(config === undefined ? [] : [config])].map((file) =>
      importGraph(file, read, project, find),
    ),
  );
  const manifest = manifestOf(project, read);
  const missing =
    installer === undefined
      ? missingPackages(graph.packages, manifest)
      : uninstalledPackages(graph.packages, project, manifest, existsSync);
  checkInstalls(missing, manifest);
  if (missing.length > 0) {
    say(Step.Installing(missing));
    runBun(installer ?? project, [
      "add",
      // The packages `installedName` doesn't count.
      ...(installer === undefined ? [] : ["--dev"]),
      "--ignore-scripts",
      ...missing,
    ]);
  }
  return { config, graph, installer, project };
};

/** The cache key for what `prepared` read. */
const keyOf = (
  { graph, installer, project }: ReturnType<typeof prepared>,
  domicile: string,
): string =>
  cacheKey(
    new Map([
      ...graph.files,
      ...settingsOf(project, readdirSync(project)).map(
        (file) => [file, readFile(file) ?? ""] as const,
      ),
      ...assetsOf(project),
    ]),
    readFile(path.join(installer ?? project, "bun.lock")) ?? "",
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

/** Install what the project lists, if anything. A package's is installed with it. */
const installed = ({
  installer,
  project,
}: ReturnType<typeof prepared>): void => {
  if (installer === undefined && listedPackages(manifestOf(project)).size > 0) {
    runBun(project, ["install", "--ignore-scripts", "--frozen-lockfile"]);
  }
};

/** Where the files the last build of the project keyed `key` found are listed. */
const listFor = (cache: string, key: string): string =>
  path.join(cache, "found", `${key}.json`);

/**
 * Build `entry`, whose project is keyed `key`, into a directory of its own, and
 * move it to its place in `cache` once it is whole: a build that fails or is
 * killed partway is never taken for a cached one, and two at once never write
 * over each other. Returns that place.
 */
const buildInto = async (
  cache: string,
  key: string,
  entry: string,
  { config, graph, project }: ReturnType<typeof prepared>,
  domicile: string,
): Promise<string> => {
  mkdirSync(cache, { recursive: true });
  const building = mkdtempSync(path.join(cache, "building-"));
  try {
    // Imported lazily: vite takes most of a second to load, and a cached
    // build needs none of it.
    const { bundle } = await import("./bundle");
    const read = await bundle(entry, building, domicile, config);
    const { extractOptions } = await import("./evaluate");
    await extractOptions(
      entry,
      path.join(building, MODULE),
      path.join(building, OPTIONS),
      domicile,
      config,
    );
    const known = new Set([...graph.files.keys()].map((f) => realpathSync(f)));
    const found = new Map([...read].filter(([file]) => !known.has(file)));
    const root = path.join(cache, keyWith(key, found, entry, project));
    const list = path.join(building, "found.json");
    writeFileSync(list, listOf(found));
    mkdirSync(path.dirname(listFor(cache, key)), { recursive: true });
    renameSync(list, listFor(cache, key));
    // Another build of the same files may have finished first.
    if (readFile(path.join(root, MODULE)) === undefined) {
      rmSync(root, { force: true, recursive: true });
      renameSync(building, root);
    }
    return root;
  } finally {
    rmSync(building, { force: true, recursive: true });
  }
};

/** Build `entry`, the shell of the package the user ran as `spec`, if any. */
const build = async (
  entry: string,
  domicile: string,
  cache: string,
  installer?: string,
  spec?: string,
): Promise<void> => {
  const read = prepared(entry, installer);
  const key = keyOf(read, domicile);
  const cached = cachedBuild(cache, key, entry, read.project);
  if (cached === undefined) {
    installed(read);
    say(Step.Bundling());
  }
  say(
    Step.Built({
      cached: cached !== undefined,
      module: MODULE,
      ...allowedFor({ ...read, entry }, domicile, spec),
      root: cached ?? (await buildInto(cache, key, entry, read, domicile)),
    }),
  );
};

/** Where `cache` has a build of `entry` as its files are now, if it has one. */
const cachedBuild = (
  cache: string,
  key: string,
  entry: string,
  project: string,
): string | undefined => {
  const list = readFile(listFor(cache, key));
  if (list === undefined) {
    return undefined;
  } else {
    const root = path.join(cache, keyWith(key, foundIn(list), entry, project));
    return readFile(path.join(root, MODULE)) === undefined ? undefined : root;
  }
};

/**
 * What {@link prepared} reads of `entry`, once it can. A mistake in the shell is
 * logged, and an edit reads it again.
 */
const preparedOnceFixed = async (
  entry: string,
): Promise<ReturnType<typeof prepared>> => {
  const stop = () => process.exit(0);
  process.once("SIGTERM", stop);
  const read = await onceItReads(
    (file) => prepared(entry, undefined, file),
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
 * stopped. Vite's dependency cache is kept per project under `cache`.
 */
const serveEntry = async (
  entry: string,
  socket: string,
  domicile: string,
  cache: string,
): Promise<void> => {
  const read = await preparedOnceFixed(entry);
  const { config, graph, project } = read;
  installed(read);
  const { DEV_MODULE, serve } = await import("./serve");
  const serving = await serve({
    cache: path.join(
      cache,
      "dev",
      createHash("sha256").update(project).digest("hex").slice(0, 16),
    ),
    config,
    domicile,
    entry,
    project,
    socket,
  });
  // Listens before saying so: whoever hears may stop it at once.
  const stopped = new Promise<void>((resolve, reject) => {
    const stop = () => {
      serving.close().then(resolve, reject);
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
  say(
    Step.Serving({
      module: DEV_MODULE,
      socket,
      ...allowedFor({ entry, graph, project }, domicile),
    }),
  );
  await stopped;
};

/** Evaluate the config module `config` into the JSON the compositor reads. */
const evaluateConfig = async (
  config: string,
  domicile: string,
  cache: string,
): Promise<void> => {
  const read = prepared(config, undefined, readFile, aliasedFile);
  const key = path.join(cache, "configs", keyOf(read, domicile));
  const out = `${key}.json`;
  // Whether the config exports a `Shell`, kept for the next evaluation.
  const exportsShell = `${key}.shell`;
  const cached = readFile(exportsShell);
  if (cached === undefined || readFile(out) === undefined) {
    installed(read);
    mkdirSync(path.dirname(out), { recursive: true });
    const { evaluate } = await import("./evaluate");
    const shell = await evaluate(config, out, domicile);
    writeFileSync(exportsShell, String(shell));
    say(Step.Evaluated(out, shell, false));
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
 * Install `spec` into its own project, then use its prebuilt module or build
 * its entry.
 */
const buildPackage = async (
  spec: string,
  domicile: string,
  cache: string,
): Promise<void> => {
  say(Step.Resolving());
  const project = packageProject(cache, spec);
  if (manifestOf(project)?.dependencies === undefined) {
    say(Step.Installing([spec]));
    mkdirSync(project, { recursive: true });
    writeFileSync(path.join(project, "package.json"), "{}\n");
    runBun(project, ["add", "--ignore-scripts", spec]);
  }
  const name = installedName(manifestOf(project) ?? {});
  const installed = path.join(project, "node_modules", name);
  const prebuilt = prebuiltOf(
    readFile(path.join(installed, "package.json")) ?? "{}",
  );
  if (prebuilt === undefined) {
    await build(entryOf(name, project), domicile, cache, project, spec);
  } else {
    const module = path.join(installed, prebuilt);
    if (readFile(module) === undefined) {
      throw new Error(unpublished(name, prebuilt));
    }
    const {
      name: called,
      origins,
      permissions,
      reasons,
    } = allowedIn(installed);
    say(
      Step.Built({
        cached: true,
        module: path.basename(module),
        origins,
        root: path.dirname(module),
        shell: { name: called, permissions, reasons, spec },
      }),
    );
  }
};

const { values } = parseArgs({
  options: {
    cache: { type: "string" },
    domicile: { type: "string" },
    entry: { type: "string" },
    evaluate: { type: "string" },
    package: { type: "string" },
    serve: { type: "string" },
    socket: { type: "string" },
  },
});
const {
  cache,
  domicile,
  entry,
  evaluate: config,
  package: spec,
  serve: served,
  socket,
} = values;

/** Start what the arguments ask for, or `undefined` if they are invalid. */
const asked = (): Promise<void> | undefined => {
  const asking = [entry, spec, config, served].filter(
    (one) => one !== undefined,
  );
  if (
    domicile === undefined ||
    cache === undefined ||
    asking.length !== 1 ||
    (served === undefined) !== (socket === undefined)
  ) {
    return undefined;
  } else if (served !== undefined && socket !== undefined) {
    return serveEntry(
      path.resolve(served),
      path.resolve(socket),
      path.resolve(domicile),
      path.resolve(cache),
    );
  } else if (config !== undefined) {
    return evaluateConfig(
      path.resolve(config),
      path.resolve(domicile),
      path.resolve(cache),
    );
  } else if (entry !== undefined) {
    return build(
      path.resolve(entry),
      path.resolve(domicile),
      path.resolve(cache),
    );
  } else if (spec === undefined) {
    return undefined;
  } else {
    return buildPackage(spec, path.resolve(domicile), path.resolve(cache));
  }
};

const building = asked();
if (building === undefined) {
  say(
    Step.Failed(
      "usage: domicile-builder (--entry <file> | --package <spec> | --evaluate <config> | --serve <file> --socket <path>) --domicile <install> --cache <dir>",
    ),
  );
  process.exit(2);
}
// Not awaited at the top level, which the sandbox's compartments can't run.
building.catch((failure: unknown) => {
  say(Step.Failed(reasonFor(failure)));
  process.exit(1);
});
