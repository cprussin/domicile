// The Electron host's hand-offs of host power to the app: each function here
// is one, and does nothing else. The security gate lets no other file hand
// host power on, and holds this file and the ones it hands that power to
// (module-hooks.ts, uncaught-errors.ts) for a signature.

import * as fs from "node:fs";
import Module from "node:module";
import type { Resolver } from "./module-hooks";
import { createRegisterHooks, registerModuleHooks } from "./module-hooks";
import { keepRunningOnUncaughtErrors } from "./uncaught-errors";

/**
 * Gives the app `files` a `node:module` with `registerHooks`, as Node's,
 * and has the hooks resolve through Node's own loader.
 */
export const giveNodeModuleHooks = (
  files: readonly string[],
  warn: (why: string) => void,
): void => {
  registerModuleHooks(files, {
    ...Module,
    registerHooks: createRegisterHooks(Module as unknown as Resolver, warn),
  });
};

/**
 * Answers the app's import of `original-fs` with Node's own fs: Electron's
 * fs without its asar reading. The host mirrors the app to plain files, so
 * Node's fs is it.
 */
export const giveOriginalFs = (): void => {
  Bun.plugin({
    name: "original-fs",
    setup: (build) => {
      build.module("original-fs", () => ({
        exports: { ...fs, default: fs },
        loader: "object",
      }));
    },
  });
};

/** Adds `members` to the app's `process`, as Electron's own has them. */
export const addToProcess = (members: object): void => {
  Object.assign(process, members);
};

/** Keeps the app's `process` running past an error it leaves uncaught. */
export const keepProcessRunning = (report: (text: string) => void): void => {
  keepRunningOnUncaughtErrors(process, report);
};
