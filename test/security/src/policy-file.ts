import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

import { CAPABILITIES } from "./capabilities";
import type { Policy } from "./policy";

/**
 * Each package's capability policy: the capabilities its shipped code uses and
 * every network address it names, in a file of this name at the package's
 * root. The gate checks code against it, and the engine's choke point will
 * read the `fetched` addresses at run time. See docs/CAPABILITIES.md.
 */
export const POLICY_FILE = "capabilities.json";

/** What a desktop does with an endpoint. */
export const KINDS = [
  "fetched",
  "opened",
  "not-fetched",
  "build-only",
] as const;

/** One package's capabilities.json. See `PackagePolicy` in ./policy. */
export const PACKAGE_POLICY = z.strictObject({
  capabilities: z.array(z.enum(CAPABILITIES)).optional(),
  endpoints: z
    .record(
      z.string(),
      z.strictObject({
        files: z.record(z.string(), z.number().int().positive()).optional(),
        // Empty only for a new endpoint the generator added: the tree test
        // refuses it until someone picks one.
        kind: z.enum(KINDS).or(z.literal("")),
        why: z.string(),
      }),
    )
    .optional(),
});

/**
 * Every package's policy in the checkout at `repository`: each of `roots` that
 * has a capabilities.json. A package without one may use nothing.
 */
export const readPolicy = async (
  repository: string,
  roots: readonly string[],
): Promise<Policy> =>
  Object.fromEntries(
    (
      await Promise.all(
        roots.map(async (root) => {
          let text: string;
          try {
            text = await readFile(join(repository, root, POLICY_FILE), "utf8");
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code === "ENOENT") {
              return [];
            }
            throw error;
          }
          return [[root, PACKAGE_POLICY.parse(JSON.parse(text))] as const];
        }),
      )
    ).flat(),
  );
