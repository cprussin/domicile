/**
 * Fetches, at once, the files the gate reads to judge `head` merged onto
 * `base`, in a partial clone such as approve keeps. Git would fetch each on
 * its own as it is read, which for a large change is hundreds of requests.
 *
 * It decides nothing: a file it leaves out is still fetched when it is read,
 * only slower.
 */

import { blobsAt } from "./blobs-at";
import { fetchMissing } from "./fetch-missing";
import { ENGINE_LAYER, LAYER_INPUTS } from "./generated";
import { SERIES } from "./patch-code";
import { runCommand } from "./run-command";

/** What the gate reads whatever the change: each package's policy and the lockfile. */
const ALWAYS_READ = /(?:^|\/)(?:package\.json|Cargo\.toml)$|^bun\.lock$/u;

export const fetchJudged = async (
  base: string,
  head: string,
): Promise<void> => {
  const mergeBase = (
    await runCommand(["git", "merge-base", base, head])
  ).trim();
  const before = await blobsAt(mergeBase, runCommand);
  const onto = await blobsAt(base, runCommand);
  const after = await blobsAt(head, runCommand);
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter(
    (path) => before.get(path) !== after.get(path),
  );
  const engineSeries = changed.some((path) => SERIES.match(path));
  const layer = changed.some(
    (path) => path === ENGINE_LAYER || LAYER_INPUTS.match(path),
  );
  const read = [
    ...changed,
    ...[...onto.keys(), ...after.keys()].filter(
      (path) =>
        ALWAYS_READ.test(path) ||
        (engineSeries && SERIES.match(path)) ||
        (layer && (path === ENGINE_LAYER || LAYER_INPUTS.match(path))),
    ),
  ];
  await fetchMissing(
    read.flatMap((path) =>
      [before, onto, after].flatMap((blobs) => blobs.get(path) ?? []),
    ),
    runCommand,
  );
};
