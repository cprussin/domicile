// `docs/media/shell-gallery.json`: the pictures Domicile took of each shell,
// by package, as the hashes they are served under. `site/scripts/docs-media.sh
// shell-gallery` writes it.

import { z } from "zod";

const hashSchema = z.string().regex(/^[\da-f]{16}$/);

const picturesSchema = z.record(
  z.string(),
  z.strictObject({ dark: hashSchema, light: hashSchema }),
);

export type Pictures = z.infer<typeof picturesSchema>;

export const parsePictures = (pictures: unknown): Pictures =>
  picturesSchema.parse(pictures);

/** The addresses of `pkg`'s pictures, or `undefined` until they are taken. */
export const picturesOf = (
  pkg: string,
  pictures: Pictures,
): { dark: string; light: string } | undefined => {
  const taken = new Map(Object.entries(pictures)).get(pkg);
  return taken === undefined
    ? undefined
    : {
        dark: `${ORIGIN}/${taken.dark}/${pictureStem(pkg)}-dark.png`,
        light: `${ORIGIN}/${taken.light}/${pictureStem(pkg)}-light.png`,
      };
};

/**
 * What `pkg`'s picture files start with. No package has a `~` in its name, so
 * no two share one.
 */
export const pictureStem = (pkg: string): string =>
  `gallery-${pkg.replace(/^@/, "").replace("/", "~")}`;

const ORIGIN = "https://media.domicile-desktop.com";
