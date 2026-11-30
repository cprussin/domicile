import { join } from "node:path";

import { z } from "zod";

import { CAPABILITIES } from "./capabilities";

/**
 * The capability policy: for each package, the capabilities its shipped code
 * uses and every network address it names. The gate checks code against it,
 * and the engine's choke point reads its `fetched` addresses at run time. See
 * platform/core/capabilities/README.md.
 */
export const POLICY_FILE = join(
  import.meta.dir,
  "..",
  "..",
  "..",
  "platform",
  "core",
  "capabilities",
  "capabilities.json",
);

/** What a desktop does with an endpoint. */
export const KINDS = [
  "fetched",
  "opened",
  "not-fetched",
  "build-only",
] as const;

/** capabilities.json's shape. See `Policy` in ./policy. */
export const POLICY = z.record(
  z.string(),
  z.strictObject({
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
  }),
);
