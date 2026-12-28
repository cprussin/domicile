// Generated from `platform/core/protocol/wire/protocol.schema.json` by
// `platform/sdk/core/codegen/generate-wire.ts`. Do not edit. Change
// `platform/core/protocol`, write its schema afresh (see `tests/schema.rs`
// there) and run `bun run generate` in `platform/sdk/core`.
//
// What an agent asks for and what a call may share, which `app-request.ts`
// reads.

import { z } from "zod";

/** Who draws a window. */
export const windowKindSchema = z.enum(["native", "browser"]);

/** A window an agent may be let reach. */
export const agentWindowSchema = z.object({
  app: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  id: z.string(),
  kind: windowKindSchema,
  title: z.string(),
});

/** What an agent may reach. */
export const agentReachSchema = z.union([
  z.object({
    type: z.literal("desk"),
  }),
  z.object({
    type: z.literal("windows"),
    windows: z.array(agentWindowSchema),
  }),
]);

/** A rectangle of a [`FrozenDesk`]'s frame, in its pixels. */
export const shotRectSchema = z.object({
  height: z.number().int().min(0).max(4_294_967_295),
  width: z.number().int().min(0).max(4_294_967_295),
  x: z.number().int().min(0).max(4_294_967_295),
  y: z.number().int().min(0).max(4_294_967_295),
});

/** A source the user picked in a [`ScreenCastDialog`]. */
export const castPickSchema = z.union([
  z.object({
    area: shotRectSchema.nullish().transform((value) => value ?? undefined),
    id: z.string(),
    type: z.literal("window"),
  }),
  z.object({
    area: shotRectSchema.nullish().transform((value) => value ?? undefined),
    id: z.string(),
    title: z.string(),
    type: z.literal("browser_window"),
  }),
  z.object({
    name: z.string(),
    type: z.literal("monitor"),
  }),
  z.object({
    position: z.tuple([
      z.number().int().min(-2_147_483_648).max(2_147_483_647),
      z.number().int().min(-2_147_483_648).max(2_147_483_647),
    ]),
    size: z.tuple([
      z.number().int().min(-2_147_483_648).max(2_147_483_647),
      z.number().int().min(-2_147_483_648).max(2_147_483_647),
    ]),
    type: z.literal("region"),
  }),
]);
