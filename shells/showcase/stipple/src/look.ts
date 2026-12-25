// How the desk looks, as the View menu sets it, kept between runs.

import { kept } from "@domicile-desktop/showcase-kit/kept";
import { z } from "zod";

/** How many shades apps and pages are drawn in. */
export const SHADES = ["one-bit", "grays", "color"] as const;

export type Shades = (typeof SHADES)[number];

export const SHADE_NAMES: Readonly<Record<Shades, string>> = {
  color: "Color",
  grays: "Grays",
  "one-bit": "Black and white",
};

/** The desktop's patterns, each `patterns/<name>.svg` in lower case. */
export const PATTERNS = [
  "Bricks",
  "Checks",
  "Dots",
  "Paper",
  "Scales",
  "Weave",
] as const;

const lookSchema = z.object({
  /** Drag an outline of a window, and move it once let go. */
  outlines: z.boolean(),
  pattern: z.enum(PATTERNS),
  shades: z.enum(SHADES),
  /** Draw boxes flying between a window and where it opened from. */
  zoomBoxes: z.boolean(),
});

export type Look = z.infer<typeof lookSchema>;

export const keptLook = kept<Look>("stipple.look.v1", lookSchema, {
  outlines: false,
  pattern: "Checks",
  shades: "one-bit",
  zoomBoxes: true,
});
