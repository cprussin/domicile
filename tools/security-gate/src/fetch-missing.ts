/**
 * Fetches those of `blobs` a partial clone, as approve keeps, lacks: in a few
 * fetches, where reading them one at a time would fetch each on its own. A
 * clone that has them all fetches nothing.
 */
import type { runCommand } from "./run-command";

export const fetchMissing = async (
  blobs: readonly string[],
  run: typeof runCommand,
): Promise<void> => {
  // The objects here already. Asking git for each of `blobs` instead would
  // fetch the ones it lacks, one by one.
  const present = new Set(
    (
      await run([
        "git",
        "cat-file",
        "--batch-all-objects",
        "--unordered",
        "--batch-check=%(objectname)",
      ])
    ).split("\n"),
  );
  const missing = [...new Set(blobs)].filter((blob) => !present.has(blob));
  if (missing.length > 0) {
    await run(
      [
        "git",
        "-c",
        "fetch.negotiationAlgorithm=noop",
        "fetch",
        "-q",
        "--no-tags",
        "--no-write-fetch-head",
        "--recurse-submodules=no",
        "--filter=blob:none",
        "--stdin",
        "origin",
      ],
      objectLines(missing),
    );
  }
};

/** `objects` as git reads them on its stdin, one a line. */
export const objectLines = (objects: readonly string[]): string =>
  objects.map((object) => `${object}\n`).join("");
