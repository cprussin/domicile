// Installs a shell package at the version it is pinned at, or the first time
// at the newest.

import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Install } from "./install-packages";
import { HOISTED, runBun } from "./install-packages";
import { shellVersion } from "./lockfile";
import { UncheckedError } from "./npm-attestations";
import { installedName, packageProject } from "./package";
import type { Installed, Pin } from "./pins";
import { readPin, writePin } from "./pins";
import { Step, say } from "./progress";
import { parseManifest } from "./project";
import { manifestOf, readFile } from "./project-files";
import type { Publisher } from "./publisher";
import { packageGround } from "./reach";
import { ageSettings, isTooNew, namesVersion } from "./release-age";
import type { Releases } from "./releases";
import { parseReleases, publishDay } from "./releases";
import { withScratch } from "./scratch";
import { publisherIn } from "./shell-publisher";

/** Where shells install and are pinned, and which versions may be. */
export type Shells = {
  readonly install: Install;
  readonly pins: string;
  /** How many days a version must have been out, if the user set that. */
  readonly wait: number | undefined;
};

/**
 * Install `spec` into its own project and `use` it there, then pin what was
 * installed. A package that never worked isn't pinned, so the next start
 * looks for a newer version.
 */
export const withPinnedPackage = async <T>(
  spec: string,
  shells: Shells,
  use: (
    project: string,
    install: Install,
    publisher: Publisher | undefined,
  ) => Promise<T>,
): Promise<T> => {
  const { pins } = shells;
  const install = installOf(shells, spec);
  const pin = readPin(pins, spec);
  const project = packageProject(install.cache, spec);
  if (pin === undefined) {
    const isNew = manifestOf(project)?.dependencies === undefined;
    const publisher = isNew
      ? await installNewest(project, spec, { ...shells, install })
      : await publisherBefore(project);
    const used = await use(project, install, publisher).catch(
      async (error: unknown) => {
        await withScratch(install.cache, (scratch) => {
          takeAway(project, scratch);
          return Promise.resolve();
        });
        throw error;
      },
    );
    writePin(pins, spec, { ...installedIn(project), publisher });
    if (isNew) {
      say(await firstRun(project, install, publisher));
    }
    return used;
  } else {
    await installPinned(spec, pin, install);
    return use(project, install, pin.publisher);
  }
};

/** How to install any version of `spec`, wherever it is made first. */
export const installOf = ({ install }: Shells, spec: string): Install => ({
  ...install,
  downloadsOf: packageProject(install.cache, spec),
});

/** Install `spec` as `pin` has it, unless it is, and return its project. */
export const installPinned = async (
  spec: string,
  pin: Pin,
  install: Install,
): Promise<string> => {
  const project = packageProject(install.cache, spec);
  if (!isInstalled(project, pin)) {
    say(Step.Installing([spec]));
    await withScratch(install.cache, async (scratch) => {
      const making = path.join(scratch, "project");
      mkdirSync(making);
      writeFileSync(path.join(making, "package.json"), pin.manifest);
      writeFileSync(path.join(making, "bun.lock"), pin.lock);
      await bunIn(making, install, [
        "install",
        "--ignore-scripts",
        ...HOISTED,
        "--frozen-lockfile",
      ]);
      moveInto(making, project);
    });
  }
  return project;
};

/**
 * Resolve the newest version of `spec` that may be used into the new project
 * `making`, and install it unless `args` say not to.
 */
export const addNewest = async (
  making: string,
  spec: string,
  { install, wait }: Shells,
  args: readonly string[] = [],
): Promise<void> => {
  mkdirSync(making);
  writeFileSync(path.join(making, "package.json"), "{}\n");
  const settings = ageSettings(spec, wait);
  if (settings !== undefined) {
    writeFileSync(path.join(making, "bunfig.toml"), settings);
  }
  await bunIn(making, install, [
    "add",
    "--ignore-scripts",
    ...HOISTED,
    // Bun keeps what it last heard of a package's versions for a while.
    "--no-cache",
    ...args,
    "--",
    spec,
  ]);
};

/**
 * Put the project `made`, in a scratch directory, in the place of `project`,
 * which goes to that directory if there is one.
 */
export const moveInto = (made: string, project: string): void => {
  mkdirSync(path.dirname(project), { recursive: true });
  if (existsSync(project)) {
    takeAway(project, path.dirname(made));
  }
  renameSync(made, project);
};

/**
 * Move `project` to `scratch`, to be deleted there. Deleted in place, one that
 * was cut short would still have the lockfile that says it is whole.
 */
const takeAway = (project: string, scratch: string): void => {
  renameSync(project, path.join(scratch, "old"));
};

/** What `project` has installed. */
export const installedIn = (project: string): Installed => ({
  lock: textOf(path.join(project, "bun.lock")),
  manifest: textOf(path.join(project, "package.json")),
});

export type InstalledShell = {
  readonly name: string;
  readonly version: string;
};

/** The shell that `project` was made for. */
export const shellIn = (project: string): InstalledShell =>
  shellOf(installedIn(project));

export const shellOf = ({ lock, manifest }: Installed): InstalledShell => {
  const name = installedName(parseManifest(manifest));
  return { name, version: shellVersion(lock, name) };
};

/**
 * When the versions of a shell were published. Only a registry says: one from
 * anywhere else, such as GitHub, has none.
 */
export const releasesOf = (
  { name, version }: InstalledShell,
  install: Install,
): Promise<Releases> =>
  /^\d+\.\d+\.\d+/.test(version)
    ? withScratch(install.cache, async (scratch) =>
        parseReleases(await bunIn(scratch, install, ["info", name, "--json"])),
      )
    : Promise.resolve(NO_RELEASES);

const NO_RELEASES: Releases = { latest: undefined, times: {} };

/** `failure`, or what to tell the user if the versions there are are too new. */
export const explained = (
  failure: unknown,
  spec: string,
  wait: number | undefined,
): unknown =>
  isTooNew(failure)
    ? new Error(
        `domicile-builder: your min_release_age is ${wait} days, and no version of ${spec} has been out that long with all of its packages.${namesVersion(spec) ? "" : ` To run a newer one, name its version, as in ${spec}@1.0.0.`}`,
        { cause: failure },
      )
    : failure;

/**
 * Who published the shell in `project`, installed before Domicile kept that.
 * It ran without this, so not reaching npm mustn't stop it.
 */
const publisherBefore = (project: string): Promise<Publisher | undefined> =>
  publisherIn(installedIn(project)).catch((error: unknown) => {
    if (error instanceof UncheckedError) {
      process.stderr.write(`${error.message}\n`);
      return undefined;
    } else {
      throw error;
    }
  });

/** The step that says which version a shell stays at. */
const firstRun = async (
  project: string,
  install: Install,
  publisher: Publisher | undefined,
): Promise<Step> => {
  const shell = shellIn(project);
  // The shell works, so not knowing its age mustn't stop it.
  const releases = await releasesOf(shell, install).catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    return NO_RELEASES;
  });
  return Step.Installed({
    name: shell.name,
    published: publishDay(releases, shell.version, new Date()),
    publisher,
    version: shell.version,
  });
};

/** Install the newest `spec` in `project`, and return who published it. */
const installNewest = (
  project: string,
  spec: string,
  shells: Shells,
): Promise<Publisher | undefined> => {
  say(Step.Installing([spec]));
  return withScratch(shells.install.cache, async (scratch) => {
    const making = path.join(scratch, "project");
    try {
      await addNewest(making, spec, shells);
    } catch (error) {
      throw explained(error, spec, shells.wait);
    }
    const publisher = await publisherIn(installedIn(making));
    moveInto(making, project);
    return publisher;
  });
};

const bunIn = (
  project: string,
  install: Install,
  args: readonly string[],
): Promise<string> =>
  runBun(
    { ground: packageGround(project, existsSync), project },
    install,
    args,
  );

const isInstalled = (project: string, pin: Pin): boolean => {
  const [lock, manifest] = ["bun.lock", "package.json"].map((name) =>
    readFile(path.join(project, name)),
  );
  return lock === pin.lock && manifest === pin.manifest;
};

const textOf = (file: string): string => {
  const text = readFile(file);
  if (text === undefined) {
    throw new Error(`domicile-builder: there is no ${file} after an install`);
  } else {
    return text;
  }
};
