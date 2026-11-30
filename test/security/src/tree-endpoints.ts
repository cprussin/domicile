/**
 * Prints the endpoint map of the checkout this runs in: what endpoints.json
 * holds, keeping each listed endpoint's `why`. A new one's is empty: write it.
 *
 *   bun test/security/src/tree-endpoints.ts > endpoints.json.new &&
 *     mv endpoints.json.new test/security/endpoints.json
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { endpointMap, READ } from "./endpoints";
import { ENDPOINTS } from "./endpoints-file";
import { treeLines } from "./tree-lines";

const { lines, roots } = await treeLines(READ);
const listed = ENDPOINTS.parse(
  JSON.parse(
    await readFile(join(import.meta.dir, "..", "endpoints.json"), "utf8"),
  ),
);
process.stdout.write(
  `${JSON.stringify(endpointMap(lines, roots, listed), undefined, 2)}\n`,
);
