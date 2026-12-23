// The index the site serves at /v1/shells.json, which its own pages and
// Settings read. A Settings from an older release reads it too, so a breaking
// change is a /v2.

import { z } from "zod";

import { layoutSchema } from "./listing";

const shellSchema = z.object({
  about: z.string(),
  /** The commit of `repository` it was built from. */
  commit: z.string(),
  integrity: z.string(),
  // Strings, not enums: an older Settings meets ones it doesn't know.
  layouts: z.array(z.union([layoutSchema, z.string()])),
  license: z.string(),
  name: z.string(),
  package: z.string(),
  permissions: z.array(z.string()),
  /** It on screen, dark and light, once Domicile has taken them. */
  pictures: z.object({ dark: z.string(), light: z.string() }).optional(),
  published: z.string(),
  /** The last version a maintainer read. */
  read: z.string(),
  repository: z.string(),
  /** Its page's address, under /shells/. */
  slug: z.string(),
  version: z.string(),
});

export const indexSchema = z.object({
  /** Newest versions that aren't shown, and why. */
  held: z.array(
    z.object({
      name: z.string(),
      package: z.string(),
      slug: z.string(),
      version: z.string(),
      why: z.string(),
    }),
  ),
  shells: z.array(shellSchema),
  takenDown: z.array(
    z.object({
      name: z.string(),
      package: z.string(),
      slug: z.string(),
      why: z.string(),
    }),
  ),
});

export type GalleryIndex = z.infer<typeof indexSchema>;
export type GalleryShell = GalleryIndex["shells"][number];
