/**
 * Prints the capability policy of the checkout this runs in: what
 * platform/core/capabilities/capabilities.json holds, keeping each listed
 * endpoint's `kind` and `why`. A new endpoint's are empty: fill them in.
 *
 *   bun test/security/src/tree-capabilities.ts > capabilities.json.new &&
 *     mv capabilities.json.new platform/core/capabilities/capabilities.json
 */
import { readFile } from "node:fs/promises";

import { READ } from "./endpoints";
import { policyMap } from "./policy";
import { POLICY, POLICY_FILE } from "./policy-file";
import { treeLines } from "./tree-lines";

const CODE =
  /\.(?:ts|tsx|js|jsx|mjs|cjs|rs|cc|cpp|h|mm|gni)$|(?:^|\/)BUILD\.gn$/u;

const { lines, roots } = await treeLines(
  new RegExp(`${CODE.source}|${READ.source}`, "u"),
);
const listed = POLICY.parse(JSON.parse(await readFile(POLICY_FILE, "utf8")));
process.stdout.write(
  `${JSON.stringify(policyMap(lines, roots, listed), undefined, 2)}\n`,
);
