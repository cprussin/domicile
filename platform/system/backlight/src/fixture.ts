// A machine for tests that answers the shell's calls on a `FakeDesktop` from
// fixed files, as the compositor would.

import { Err, Ok } from "@cprussin/option-result";
import type { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { fakeListening } from "@domicile-desktop/sdk/fake-desktop";
import type { Listened } from "@domicile-desktop/sdk/system";
import { FileType, SystemErrorKind } from "@domicile-desktop/sdk/system";

/** A ThinkPad's `/sys/class/backlight`, recorded, at 9 of 15. */
export const THINKPAD_BACKLIGHT: Readonly<Record<string, string>> = {
  "/sys/class/backlight/acpi_video0/brightness": "9\n",
  "/sys/class/backlight/acpi_video0/max_brightness": "15\n",
  "/sys/class/backlight/acpi_video0/type": "firmware\n",
};

/**
 * Answers the calls the shell makes for the backlight. `files` maps a path to
 * its contents; a directory lists the files under it. logind's
 * `SetBrightness` returns nothing. Other reads, watches and D-Bus calls, such
 * as the battery's, stay unanswered. Returns the watch of the kernel's
 * changes, which the test can `say`.
 */
export const answerBacklight = (
  fake: FakeDesktop,
  files: Readonly<Record<string, string>>,
) => {
  const changes = fakeListening<Listened<string>>();
  fake.answer("files.readDir", (path) =>
    UNDER_BACKLIGHT.test(path) ? Ok(entriesUnder(files, path)) : unanswered(),
  );
  fake.answer("files.readText", (path) => {
    const contents = files[path];
    if (!UNDER_BACKLIGHT.test(path)) {
      return unanswered();
    } else if (contents === undefined) {
      return Err({ kind: SystemErrorKind.NotFound, message: path });
    } else {
      return Ok(contents);
    }
  });
  fake.answer("files.watchDevices", (subsystems) =>
    subsystems.includes("backlight") ? changes.answer() : unanswered(),
  );
  fake.answer("dbus.call", ({ member }) =>
    member === "SetBrightness" ? Ok({ body: [], signature: "" }) : unanswered(),
  );
  return changes;
};

const unanswered = (): Promise<never> => new Promise(() => undefined);

/** The files and directories right under `path`, as symlinks, like `/sys`'s. */
const entriesUnder = (
  files: Readonly<Record<string, string>>,
  path: string,
) => {
  const names = Object.keys(files)
    .filter((file) => file.startsWith(`${path}/`))
    .map((file) => file.slice(path.length + 1).split("/")[0] ?? "");
  return [...new Set(names)].map((name) => ({
    fileType: FileType.Symlink,
    name,
  }));
};

const UNDER_BACKLIGHT = /^\/sys\/class\/backlight(\/|$)/;
