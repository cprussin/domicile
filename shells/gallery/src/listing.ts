// `shells.json`: the shells in the gallery. Its authors add to it by pull
// request. What a shell asks for, its version and its license come from its npm
// package; `permissions`, `read` and `repository` say how far a maintainer's
// reading goes. See ../README.md.

import { z } from "zod";

import { wantedSchema } from "./permissions";
import { isRelease } from "./version";

/** Plain text on one line: no control characters, and none that reorder it. */
const line = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/^[^\p{C}\p{Zl}\p{Zp}]*$/u, "has a character that doesn't show")
    .refine((text) => text === text.trim(), "starts or ends with a space");

export const layoutSchema = z.enum(["floating", "tiling", "touch"]);

const listingSchema = z.strictObject({
  about: line(120),
  layouts: z.array(layoutSchema).min(1).refine(isUnique, "repeats a layout"),
  name: line(30).refine(
    (name) => !["", "share"].includes(slugOf(name)),
    "can't be a page's address",
  ),
  package: z
    .string()
    .max(214)
    .regex(/^(?:@[a-z\d][a-z\d._-]*\/)?[a-z\d][a-z\d._-]*$/),
  /**
   * The most it may ask for with no further reading. "signed-in-pages" is for every
   * website, "signed-in-pages https://mail.google.com" for one.
   */
  permissions: z.array(wantedSchema).refine(isUnique, "repeats a permission"),
  /** The last version a maintainer read. */
  read: z.string().refine(isRelease, "isn't a released version"),
  /** The only repository its versions may be built from. */
  repository: z
    .string()
    .regex(/^https:\/\/github\.com\/[A-Za-z\d-]+\/[A-Za-z\d._-]+$/),
  /** Why it was taken down, told to those running it. */
  takenDown: line(200).optional(),
});

export type Listing = z.infer<typeof listingSchema>;

export const parseListings = (listings: unknown): Listing[] =>
  z
    .array(listingSchema)
    .superRefine((all, context) => {
      for (const [index, listing] of all.entries()) {
        const earlier = all.slice(0, index);
        if (earlier.some((other) => other.package === listing.package)) {
          context.addIssue(`${listing.package} is listed twice`);
        }
        if (
          earlier.some((other) => slugOf(other.name) === slugOf(listing.name))
        ) {
          context.addIssue(`two shells are named ${listing.name}`);
        }
      }
    })
    .parse(listings);

/** A shell's part of its page's address, from its name. */
export const slugOf = (name: string): string =>
  name
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z\d]+/g, "-")
    .replaceAll(/^-|-$/g, "");

// Hoisted: the schema above reads it as the module loads.
function isUnique(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}
