// Installs a shell package at the version it is pinned at, or the first time
// at the newest.

import {
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import type { Install } from "./install-packages";
import { runBun } from "./install-packages";
import { shellVersion } from "./lockfile";
import { installedName, packageProject } from "./package";
import type { Pin } from "./pins";
import { readPin, writePin } from "./pins";
import { Step, say } from "./progress";
import { parseManifest } from "./project";
import { manifestOf, readFile } from "./project-files";
import { packageGround } from "./reach";
import { ageSettings, isTooNew, namesVersion } from "./release-age";
import type { Releases } from "./releases";
import { parseReleases, publishDay } from "./releases";
import { withScratch } from "./scratch";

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
  use: (project: string, install: Install) => Promise<T>,
): Promise<T> => {
  const { pins } = shells;
  const install = installOf(shells, spec);
  const pin = readPin(pins, spec);
  const project = packageProject(install.cache, spec);
  if (pin === undefined) {
    const isNew = manifestOf(project)?.dependencies === undefined;
    if (isNew) {
      await installNewest(project, spec, { ...shells, install });
    }
    const used = await use(project, install).catch((error: unknown) => {
      rmSync(project, { force: true, recursive: true });
      throw error;
    });
    writePin(pins, spec, pinOf(project));
    if (isNew) {
      say(await firstRun(project, install));
    }
    return used;
  } else {
    await installPinned(spec, pin, install);
    return use(project, install);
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
    // Bun keeps what it last heard of a package's versions for a while.
    "--no-cache",
    ...args,
    "--",
    spec,
  ]);
};

/** Put the project `made` in the place of `project`, if there is one. */
export const moveInto = (made: string, project: string): void => {
  mkdirSync(path.dirname(project), { recursive: true });
  rmSync(project, { force: true, recursive: true });
  renameSync(made, project);
};

/** The pin of what `project` has installed. */
export const pinOf = (project: string): Pin => ({
  lock: textOf(path.join(project, "bun.lock")),
  manifest: textOf(path.join(project, "package.json")),
});

export type InstalledShell = {
  readonly name: string;
  readonly version: string;
};

/** The shell that `project` was made for. */
export const shellIn = (project: string): InstalledShell =>
  shellOf(pinOf(project));

export const shellOf = ({ lock, manifest }: Pin): InstalledShell => {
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

/** The step that says which version a shell stays at. */
const firstRun = async (project: string, install: Install): Promise<Step> => {
  const shell = shellIn(project);
  // The shell works, so not knowing its age mustn't stop it.
  const releases = await releasesOf(shell, install).catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    return NO_RELEASES;
  });
  return Step.Installed(
    shell.name,
    shell.version,
    publishDay(releases, shell.version, new Date()),
  );
};

const installNewest = async (
  project: string,
  spec: string,
  shells: Shells,
): Promise<void> => {
  say(Step.Installing([spec]));
  await withScratch(shells.install.cache, async (scratch) => {
    const making = path.join(scratch, "project");
    try {
      await addNewest(making, spec, shells);
    } catch (error) {
      throw explained(error, spec, shells.wait);
    }
    moveInto(making, project);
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
