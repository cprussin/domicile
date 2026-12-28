// Finds a shell package's update, shows what it changes, and makes it once
// the user agrees.

import { writeFileSync } from "node:fs";
import path from "node:path";

import { fileChanges } from "./file-changes";
import type { Install } from "./install-packages";
import { lockedPackages, packageChanges } from "./lockfile";
import type { Shells } from "./pinned-package";
import {
  addNewest,
  explained,
  installedIn,
  installOf,
  installPinned,
  moveInto,
  releasesOf,
  shellIn,
  shellOf,
} from "./pinned-package";
import type { Pin } from "./pins";
import { readPin, readPins, writePin } from "./pins";
import { Step, say } from "./progress";
import type { Publisher } from "./publisher";
import { publisherChange } from "./publisher-change";
import { isTooNew, namesVersion, packageAtVersion } from "./release-age";
import type { Releases } from "./releases";
import { isHeldBack, publishedOn, waiting } from "./releases";
import { withScratch } from "./scratch";
import { pinnedPublisher, publisherIn } from "./shell-publisher";

/**
 * Update the shell that `asked` names, or put it at the version it names.
 *
 * The new version is built before the user is asked, so they are never
 * offered one that doesn't build. What they saw is what is installed.
 *
 * @param build - Builds the shell installed in a project, run as `spec`.
 * @param isAccepted - Resolves once the user answers.
 */
export const updateShell = async (
  asked: string,
  shells: Shells,
  build: (
    project: string,
    install: Install,
    spec: string,
    publisher: Publisher | undefined,
  ) => Promise<unknown>,
  isAccepted: () => Promise<boolean>,
): Promise<void> => {
  const { pins, wait } = shells;
  const { named, pin, spec } = pinnedAs(asked, pins);
  const install = installOf(shells, spec);
  const project = await installPinned(spec, pin, install);
  const shell = shellIn(project);
  const { name, version: from } = shell;
  const releases = await releasesOf(shell, install);
  const now = new Date();
  await withScratch(install.cache, async (scratch) => {
    const made = path.join(scratch, "project");
    const to = await installNewer(
      { asked, from, made, named, now, releases },
      { ...shells, install },
    );
    if (to === undefined) {
      say(Step.Current(spec, from, waiting(releases, wait, now)));
    } else {
      const publisher = await publisherIn(installedIn(made));
      const last = await pinnedPublisher(pin);
      await build(made, install, spec, publisher);
      const changes = path.join(scratch, "changes.diff");
      const { text, unreadable, ...files } = fileChanges(name, project, made);
      writeFileSync(changes, text);
      say(
        Step.Update({
          changes,
          files,
          from,
          name,
          packages: packageChanges(
            name,
            lockedPackages(pin.lock),
            // With those the build added, as the pin's has.
            lockedPackages(installedIn(made).lock),
          ),
          published: publishedOn(releases, to, now),
          publisher: publisherChange(last, publisher),
          spec,
          to,
          unreadable,
          waiting: named ? undefined : waiting(releases, wait, now),
        }),
      );
      if (await isAccepted()) {
        const accepted = { ...installedIn(made), publisher };
        moveInto(made, project);
        writePin(pins, spec, accepted);
        say(Step.Updated());
      } else {
        say(Step.Kept());
      }
    }
  });
};

/** Say each pinned shell's version, and the one it can update to. */
export const listUpdates = async (shells: Shells): Promise<void> => {
  for (const { pin, spec } of readPins(shells.pins)) {
    say(await listed(spec, pin, shells));
  }
};

type Pinned = {
  /** Whether the user names the version to go to. */
  readonly named: boolean;
  readonly pin: Pin;
  readonly spec: string;
};

/** The pin that `asked` is about, which may name another version of it. */
const pinnedAs = (asked: string, pins: string): Pinned => {
  const at = /^(github:[^#]+)#.+$|^(.+)@[^/@]+$/.exec(asked);
  const base = at?.[1] ?? at?.[2];
  const other = base === undefined ? undefined : readPin(pins, base);
  const pin = readPin(pins, asked);
  const kept = keptAt(asked, pins);
  if (
    base !== undefined &&
    other !== undefined &&
    // One that ran by a tag or a branch is a shell of its own, with updates.
    (pin === undefined || namesVersion(asked))
  ) {
    return { named: true, pin: other, spec: base };
  } else if (kept !== undefined && (pin === undefined || namesVersion(asked))) {
    // The version is part of its name, so it can't move to another.
    const next =
      namesVersion(asked) && asked !== kept
        ? asked
        : `${packageAtVersion(kept)}@<version>`;
    throw new Error(
      `domicile-builder: ${kept} runs at the version it names. To move to another, name that one: domicile try-shell ${next}`,
    );
  } else if (pin === undefined) {
    throw new Error(
      `domicile-builder: ${asked} hasn't run on this computer, so it has no version to update. To run it: domicile load-shell ${asked}`,
    );
  } else {
    return { named: false, pin, spec: asked };
  }
};

/** The pinned shell that names its version, as one tried from the gallery. */
const keptAt = (asked: string, pins: string): string | undefined => {
  const shell = packageAtVersion(asked) ?? asked;
  const kept = readPins(pins).filter(
    ({ spec }) => packageAtVersion(spec) === shell,
  );
  return (kept.find(({ spec }) => spec === asked) ?? kept.at(-1))?.spec;
};

type Search = {
  readonly asked: string;
  /** The version there is. */
  readonly from: string;
  /** The new project to install in. */
  readonly made: string;
  readonly named: boolean;
  readonly now: Date;
  readonly releases: Releases;
};

/**
 * Install the version of the shell that `asked` finds, and return it, or
 * `undefined` if there's nothing to update to.
 */
const installNewer = async (
  { asked, from, made, named, now, releases }: Search,
  shells: Shells,
  args: readonly string[] = [],
): Promise<string | undefined> => {
  // The user named a version that isn't old enough yet, so any that is came
  // out before it.
  const isEarly = !named && isHeldBack(releases, from, shells.wait, now);
  const isFound =
    !isEarly &&
    (await addNewest(made, asked, shells, args).then(
      () => true,
      (error: unknown) => {
        if (isTooNew(error) && !named) {
          return false;
        } else {
          throw explained(error, asked, shells.wait);
        }
      },
    ));
  const to = isFound ? shellIn(made).version : from;
  return to === from ? undefined : to;
};

const listed = async (
  spec: string,
  pin: Pin,
  shells: Shells,
): Promise<Step> => {
  const shell = shellOf(pin);
  const from = shell.version;
  const install = installOf(shells, spec);
  try {
    const releases = await releasesOf(shell, install);
    const to = await withScratch(install.cache, (scratch) =>
      installNewer(
        {
          asked: packageAtVersion(spec) ?? spec,
          from,
          made: path.join(scratch, "project"),
          named: false,
          now: new Date(),
          releases,
        },
        { ...shells, install },
        ["--lockfile-only"],
      ),
    );
    // The user may have named one newer than the newest that npm offers.
    const isBack =
      to !== undefined && namesVersion(spec) && Bun.semver.order(to, from) < 0;
    return Step.Listed(spec, from, isBack ? undefined : to);
  } catch (error) {
    return Step.Unlisted(
      spec,
      from,
      error instanceof Error ? error.message : String(error),
    );
  }
};
