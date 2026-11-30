/**
 * Prints the endpoint map of the checkout this runs in: what the network
 * policy holds, keeping each listed endpoint's `kind` and `why`. A new one's
 * are empty: fill them in.
 *
 *   bun test/security/src/tree-endpoints.ts > endpoints.json.new &&
 *     mv endpoints.json.new platform/core/network-policy/endpoints.json
 */
import { readFile } from "node:fs/promises";

import { endpointMap, READ } from "./endpoints";
import { ENDPOINTS, ENDPOINTS_FILE } from "./endpoints-file";
import { treeLines } from "./tree-lines";

const { lines, roots } = await treeLines(READ);
const listed = ENDPOINTS.parse(
  JSON.parse(await readFile(ENDPOINTS_FILE, "utf8")),
);
process.stdout.write(
  `${JSON.stringify(endpointMap(lines, roots, listed), undefined, 2)}\n`,
);
