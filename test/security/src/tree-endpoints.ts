/**
 * Prints the endpoint map of the checkout this runs in: what endpoints.json
 * holds.
 *
 *   bun test/security/src/tree-endpoints.ts > test/security/endpoints.json
 */
import { endpointMap, READ } from "./endpoints";
import { treeLines } from "./tree-lines";

const { lines, roots } = await treeLines(READ);
process.stdout.write(
  `${JSON.stringify(endpointMap(lines, roots), undefined, 2)}\n`,
);
