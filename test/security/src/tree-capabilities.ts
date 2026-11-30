/**
 * Prints the capability map of the checkout this runs in: what
 * capabilities.json holds.
 *
 *   bun test/security/src/tree-capabilities.ts > test/security/capabilities.json
 */
import { capabilityMap } from "./capability-findings";
import { treeLines } from "./tree-lines";

const { lines, roots } = await treeLines(
  /\.(?:ts|tsx|js|jsx|mjs|cjs|rs|cc|cpp|h|mm|gni)$|(?:^|\/)BUILD\.gn$/u,
);
process.stdout.write(
  `${JSON.stringify(capabilityMap(lines, roots), undefined, 2)}\n`,
);
