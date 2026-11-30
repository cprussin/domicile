import { z } from "zod";

/** endpoints.json's shape. See `EndpointMap` in ./endpoints. */
export const ENDPOINTS = z.record(
  z.string(),
  z.strictObject({ packages: z.array(z.string()), why: z.string() }),
);
