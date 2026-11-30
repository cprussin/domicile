/**
 * Checks every package's package-policy.json against the checkout this runs in:
 * each must hold exactly the capabilities its shipped code uses and the network
 * addresses it names, every address with a kind and a reason, and no address
 * whose host is built at run time may be `fetched`. With `--write`, rewrites
 * them instead, keeping each listed address's `kind` and `why`; a new one's are
 * empty, to fill in.
 *
 *   bun test/security/src/tree-capabilities.ts --write
 */
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { anyHost, READ } from "./endpoints";
import type { PackagePolicy } from "./policy";
import { policyMap } from "./policy";
import { POLICY_FILE, readPolicy } from "./policy-file";
import { runCommand } from "./run-command";
import { treeLines } from "./tree-lines";

const CODE =
  /\.(?:ts|tsx|js|jsx|mjs|cjs|rs|cc|cpp|h|mm|gni)$|(?:^|\/)BUILD\.gn$/u;

const repository = (
  await runCommand(["git", "rev-parse", "--show-toplevel"])
).trim();
const { lines, roots } = await treeLines(
  new RegExp(`${CODE.source}|${READ.source}`, "u"),
);
const listed = await readPolicy(repository, roots);
const wanted = policyMap(lines, roots, listed);
const text = (policy: PackagePolicy): string =>
  `${JSON.stringify(policy, undefined, 2)}\n`;

if (process.argv.includes("--write")) {
  for (const root of roots) {
    const file = join(repository, root, POLICY_FILE);
    const policy = wanted[root];
    await (policy === undefined
      ? rm(file, { force: true })
      : writeFile(file, text(policy)));
  }
  process.stdout.write(
    `wrote ${Object.keys(wanted).length} packages' ${POLICY_FILE}; run biome check --write on them\n`,
  );
} else {
  const sorted = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map(sorted);
    }
    if (value === null || typeof value !== "object") {
      return value;
    }
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([key, inner]) => [key, sorted(inner)]),
    );
  };
  const problems: string[] = [];
  for (const root of [
    ...new Set([...Object.keys(wanted), ...Object.keys(listed)]),
  ].sort()) {
    const want = JSON.stringify(sorted(wanted[root] ?? null));
    const have = JSON.stringify(sorted(listed[root] ?? null));
    if (want !== have) {
      problems.push(
        `${root}/${POLICY_FILE} differs from the code:\n  code: ${want}\n  file: ${have}`,
      );
    }
    for (const [endpoint, { kind, why }] of Object.entries(
      listed[root]?.endpoints ?? {},
    )) {
      if (kind === "" || why.trim() === "") {
        problems.push(
          `${endpoint} in ${root}: give it a kind (fetched, opened, not-fetched or build-only) and say why it is reached and what it carries`,
        );
      }
      // The run-time choke point allows `fetched` addresses, so one has to
      // name its host: one built at run time would let the desktop reach
      // anywhere.
      if (kind === "fetched" && anyHost(endpoint)) {
        problems.push(
          `${endpoint} in ${root}: a fetched address must name its host, and this one builds it at run time`,
        );
      }
    }
  }
  if (problems.length > 0) {
    process.stdout.write(
      `FAIL:\n${problems.map((problem) => `- ${problem}`).join("\n")}\nRegenerate: bun test/security/src/tree-capabilities.ts --write\n`,
    );
    process.exit(1);
  }
  process.stdout.write(
    `ok: ${Object.keys(listed).length} packages' ${POLICY_FILE} match and explain their code\n`,
  );
}
