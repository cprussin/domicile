// Installs a shell package at the version it is pinned at, or at the newest
// the first time.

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
import { packageProject } from "./package";
import type { Pin } from "./pins";
import { readPin, writePin } from "./pins";
import { Step, say } from "./progress";
import { manifestOf, readFile } from "./project-files";
import { packageGround } from "./reach";
import { withScratch } from "./scratch";

/**
 * Install `spec` into its own project and `use` it there, then pin what was
 * installed. A package that never worked isn't pinned, so the next start
 * looks for a newer version.
 */
export const withPinnedPackage = async (
  spec: string,
  pins: string,
  install: Install,
  use: (project: string) => Promise<void>,
): Promise<void> => {
  const pin = readPin(pins, spec);
  const project = packageProject(install.cache, spec);
  if (!isInstalled(project, pin)) {
    say(Step.Installing([spec]));
    await installed(project, install, spec, pin);
  }
  try {
    await use(project);
  } catch (error) {
    if (pin === undefined) {
      rmSync(project, { force: true, recursive: true });
    }
    throw error;
  }
  const now = pinOf(project);
  if (!isSame(now, pin)) {
    writePin(pins, spec, now);
  }
};

/** Whether `project` holds what `pin` says, or any version without one. */
const isInstalled = (project: string, pin: Pin | undefined): boolean =>
  manifestOf(project)?.dependencies !== undefined &&
  (pin === undefined || isSame(pinOf(project), pin));

const isSame = (one: Pin, other: Pin | undefined): boolean =>
  one.lock === other?.lock && one.manifest === other.manifest;

/** The pin of what `project` has installed. */
const pinOf = (project: string): Pin => ({
  lock: textOf(path.join(project, "bun.lock")),
  manifest: textOf(path.join(project, "package.json")),
});

const textOf = (file: string): string => {
  const text = readFile(file);
  if (text === undefined) {
    throw new Error(`domicile-builder: there is no ${file} after an install`);
  } else {
    return text;
  }
};

/** Install into `project`, which holds nothing until the install ends well. */
const installed = async (
  project: string,
  install: Install,
  spec: string,
  pin: Pin | undefined,
): Promise<void> => {
  mkdirSync(path.dirname(project), { recursive: true });
  await withScratch(install.cache, async (scratch) => {
    const making = path.join(scratch, "project");
    mkdirSync(making);
    writeFileSync(path.join(making, "package.json"), pin?.manifest ?? "{}\n");
    if (pin !== undefined) {
      writeFileSync(path.join(making, "bun.lock"), pin.lock);
    }
    await runBun(
      { ground: packageGround(making, existsSync), project: making },
      { ...install, downloadsOf: project },
      pin === undefined
        ? ["add", "--ignore-scripts", "--no-cache", "--", spec]
        : ["install", "--ignore-scripts", "--frozen-lockfile"],
    );
    rmSync(project, { force: true, recursive: true });
    renameSync(making, project);
  });
};
