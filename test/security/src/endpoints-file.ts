import { join } from "node:path";

import { z } from "zod";

/**
 * The network policy: every endpoint shipped code names. The gate checks code
 * against it, and the engine's choke point reads its `fetched` entries at run
 * time. See platform/core/network-policy/README.md.
 */
export const ENDPOINTS_FILE = join(
  import.meta.dir,
  "..",
  "..",
  "..",
  "platform",
  "core",
  "network-policy",
  "endpoints.json",
);

/** What a desktop does with an endpoint. */
export const KINDS = [
  "fetched",
  "opened",
  "not-fetched",
  "build-only",
] as const;

/** endpoints.json's shape. See `EndpointMap` in ./endpoints. */
export const ENDPOINTS = z.record(
  z.string(),
  z.strictObject({
    files: z.record(z.string(), z.number().int().positive()).optional(),
    // Empty only for a new endpoint the generator added: the tree test
    // refuses it until someone picks one.
    kind: z.enum(KINDS).or(z.literal("")),
    packages: z.array(z.string()),
    why: z.string(),
  }),
);
