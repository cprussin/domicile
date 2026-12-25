import { addedLines } from "./added-lines";
import { changedContents } from "./changed-contents";
import type { ChangedFile } from "./changed-file";
import { packageUses } from "./package-uses";
import type { PackagePolicyChanges } from "./policy-changes";
import { policyChanges } from "./policy-changes";

/**
 * What the change among `files` from `base` to `head` does to each package's
 * policy, with each place the package's code uses what an entry allows.
 */
export const policyChangesBetween = async (
  base: string,
  head: string,
  files: readonly ChangedFile[],
): Promise<PackagePolicyChanges[]> => {
  const contents = await changedContents(
    base,
    head,
    files.filter(({ path }) => /(?:^|\/)package\.json$/u.test(path)),
  );
  const added = await addedLines(base, head);
  // Only a package whose policy changes has its code read: the repository's
  // own package.json is the manifest of every file outside a package, its
  // videos included.
  const uses = await packageUses(
    head,
    policyChanges(contents, added).map(({ root }) => root),
  );
  return policyChanges(contents, added, uses);
};
