// Runs Bun processes sandboxed outside a Domicile install, as its wrappers
// run them inside one: for the tests of the packages whose processes it
// ships.

import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { writeGraphs } from "./compile-graph.ts";

const RUN_GRAPH = join(import.meta.dir, "run-graph.ts");

/** The runtime a process runs on: Bun, or Node (the Electron host's). */
export type Runtime = "bun" | "node";

/**
 * The environment that runs each of `entries`, paths under `root`, in the
 * sandbox, as a Domicile install's wrappers do: the runtime preloads the
 * loader, and the processes it starts inherit that. On Bun, tail calls keep
 * their callers' frames, so the sandbox sees who makes a use
 * (`keepsCallers`); Node keeps every frame.
 */
export const sandboxedEnv = async (
  root: string,
  entries: readonly string[],
  runtime: Runtime = "bun",
): Promise<Record<string, string>> => {
  const directory = await mkdtemp(join(tmpdir(), "sandbox-"));
  const graphs = join(directory, "graphs");
  writeGraphs(root, entries, graphs);
  const preload = join(directory, "preload.mjs");
  await writeFile(
    preload,
    `import { runSandboxed } from ${JSON.stringify(RUN_GRAPH)};\nrunSandboxed(${JSON.stringify(graphs)}, ${JSON.stringify(root)}, process.argv[1]);\n`,
  );
  return runtime === "bun"
    ? { BUN_JSC_useTailCalls: "0", BUN_OPTIONS: `--preload=${preload}` }
    : { NODE_OPTIONS: `--import=${preload}` };
};
