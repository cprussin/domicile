// The steps that run a shell's own code, which this program starts itself
// again for, in a box.

import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";

import { DEV_MODULE } from "./dev-module";
import { passed } from "./found-files";
import { holdsHome } from "./home";
import { Step, say } from "./progress";
import { projectOf, viteConfigOf } from "./project";

/**
 * What a step leaves in its scratch directory: the shell and the files its
 * build read, or a config and whether it exports a `Shell`.
 */
export const BUILT = "built";
export const FOUND = "found.json";
export const EVALUATED = "config.json";
export const EXPORTS_SHELL = "exports-shell";

/** The built module's file name in its output directory. */
export const MODULE = "shell.js";

/** The shell's declared options, beside the module, for the Settings app. */
const OPTIONS = "options.json";

/** Bundle `entry` into `scratch`. */
export const buildConfined = async (
  entry: string,
  domicile: string,
  scratch: string,
): Promise<void> => {
  const out = path.join(scratch, BUILT);
  const config = viteConfigOf(
    projectOf(entry, existsSync, holdsHome),
    existsSync,
  );
  const { bundle } = await import("./bundle");
  const found = await bundle(entry, out, domicile, config);
  writeFileSync(path.join(scratch, FOUND), passed(found));
  const { extractOptions } = await import("./evaluate");
  await extractOptions(
    entry,
    path.join(out, MODULE),
    path.join(out, OPTIONS),
    domicile,
    config,
  );
};

/** Evaluate `config` into `scratch`. */
export const evaluateConfined = async (
  config: string,
  domicile: string,
  scratch: string,
): Promise<void> => {
  const { evaluate } = await import("./evaluate");
  const shell = await evaluate(config, path.join(scratch, EVALUATED), domicile);
  writeFileSync(path.join(scratch, EXPORTS_SHELL), String(shell));
};

/** Serve `entry` on `socket` until stopped. */
export const serveConfined = async (
  entry: string,
  socket: string,
  domicile: string,
  cache: string,
): Promise<void> => {
  const project = projectOf(entry, existsSync, holdsHome);
  const { serve } = await import("./serve");
  const serving = await serve({
    cache,
    config: viteConfigOf(project, existsSync),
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
    // What the shell may do is for the program that started this to say.
    Step.Serving({
      module: DEV_MODULE,
      origins: [],
      shell: {
        name: undefined,
        permissions: undefined,
        reasons: {},
        sites: [],
        spec: entry,
      },
      socket,
    }),
  );
  await stopped;
};
