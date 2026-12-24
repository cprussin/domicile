// Generated from `platform/system/files/wire/files.schema.json` by
// `platform/sdk/core/codegen/generate-wire.ts`. Do not edit. Change
// `platform/system/files/src/wire.rs`, write its schema afresh (see
// `tests/files_schema.rs` there) and run `bun run generate` in
// `platform/sdk/core`.
//
// What `domicile-files` answers and tells the Files app, which parses it. A
// parse drops keys it does not know, so a newer service can add fields.

import { z } from "zod";

/** Why something was not done, as the app words it. */
export const troubleSchema = z.enum([
  "taken",
  "bad_name",
  "missing",
  "no_trash",
  "no_room",
  "too_big",
  "into_itself",
  "damaged",
  "locked",
  "canceled",
  "no_answer",
  "in_use",
  "not_allowed",
  "other",
]);

/**
 * An item something was not done to. `why` is for the logs; `trouble` is for
 * the user.
 */
export const failureSchema = z.object({
  path: z.string(),
  trouble: troubleSchema,
  why: z.string(),
});

export const itemKindSchema = z.enum([
  "file",
  "folder",
  "broken_link",
  "special",
]);

/** One thing in a folder. */
export const itemSchema = z.object({
  kind: itemKindSchema,
  link: z.boolean(),
  modified_ms: z
    .number()
    .int()
    .nullish()
    .transform((value) => value ?? undefined),
  name: z.string(),
  size: z.number().int().min(0),
});

/** One thing a search found. */
export const hitSchema = z.object({
  item: itemSchema,
  line: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  path: z.string(),
});

/** A message the service sends unasked. */
export const filesEventSchema = z.union([
  z.object({
    done: z.number().int().min(0),
    total: z.number().int().min(0),
    transfer: z.number().int().min(0),
    type: z.literal("progress"),
  }),
  z.object({
    hits: z.array(hitSchema),
    search: z.number().int().min(0),
    type: z.literal("found"),
  }),
]);

/** One thing in the trash. */
export const trashedItemSchema = z.object({
  deleted: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  item: itemSchema,
  path: z.string(),
  was: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
});

/** An app that opens a file. */
export const openerSchema = z.object({
  id: z.string(),
  name: z.string(),
});

/** Where an item was and where it is. */
export const moveSchema = z.object({
  from: z.string(),
  to: z.string(),
});

/** The reply to one request. */
export const filesReplySchema = z.union([
  z.object({
    items: z.array(itemSchema),
    type: z.literal("listing"),
    unnamed: z.number().int().min(0).max(4_294_967_295),
  }),
  z.object({
    path: z.string(),
    type: z.literal("renamed"),
  }),
  z.object({
    path: z.string(),
    type: z.literal("saved"),
  }),
  z.object({
    type: z.literal("appended"),
  }),
  z.object({
    folders: z.array(z.string()),
    items: z.array(trashedItemSchema),
    type: z.literal("trash"),
    unnamed: z.number().int().min(0).max(4_294_967_295),
  }),
  z.object({
    apps: z.array(openerSchema),
    known: z.boolean(),
    type: z.literal("openers"),
  }),
  z.object({
    free: z.number().int().min(0),
    total: z.number().int().min(0),
    type: z.literal("space"),
  }),
  z.object({
    changed: z.number().int(),
    picture: z
      .string()
      .nullish()
      .transform((value) => value ?? undefined),
    type: z.literal("thumbnail"),
  }),
  z.object({
    type: z.literal("thumbnail_kept"),
  }),
  z.object({
    failed: z.array(failureSchema),
    moved: z.array(moveSchema),
    type: z.literal("moved"),
  }),
  z.object({
    failed: z.array(failureSchema),
    moved: z.array(moveSchema),
    replaced: z.array(moveSchema),
    type: z.literal("transferred"),
  }),
  z.object({
    all: z.boolean(),
    type: z.literal("searched"),
  }),
  z.object({
    type: z.literal("canceled"),
  }),
  z.object({
    failed: z.array(failureSchema),
    type: z.literal("deleted"),
  }),
  z.object({
    trouble: troubleSchema,
    type: z.literal("refused"),
    why: z.string(),
  }),
]);
