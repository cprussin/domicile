// The desk's palette, as the user sets it, kept between runs.

import { kept } from "@domicile-desktop/showcase-kit/kept";
import { z } from "zod";

export const PALETTES = ["amber", "green", "ice", "paper"] as const;

export type PaletteName = (typeof PALETTES)[number];

export type Palette = {
  background: string;
  text: string;
  dim: string;
  bright: string;
  /** What an app's white is drawn as. */
  tint: string;
};

export const PALETTE: Readonly<Record<PaletteName, Palette>> = {
  amber: {
    background: "#120c05",
    bright: "#ffe0ae",
    dim: "#a06a2c",
    text: "#ffb454",
    tint: "brightness(0.55) sepia(1) saturate(2.57) hue-rotate(-6deg) brightness(1.11)",
  },
  green: {
    background: "#06110a",
    bright: "#d6ffdd",
    dim: "#3d8650",
    text: "#6ee787",
    tint: "brightness(0.48) sepia(1) saturate(2.15) hue-rotate(80deg) brightness(1.34)",
  },
  ice: {
    background: "#080e15",
    bright: "#e6f5ff",
    dim: "#527fa3",
    text: "#9fd3ff",
    tint: "brightness(0.55) sepia(1) saturate(1.32) hue-rotate(166deg) brightness(1.2)",
  },
  paper: {
    background: "#f4efe2",
    bright: "#000000",
    dim: "#7d745f",
    text: "#2a251c",
    tint: "brightness(0.65) sepia(1) saturate(0.23) hue-rotate(7deg) brightness(1.2)",
  },
};

const lookSchema = z.object({
  palette: z.enum(PALETTES),
  scanlines: z.boolean(),
  /** Whether apps and pages are drawn in the palette too. */
  tint: z.boolean(),
});

export type Look = z.infer<typeof lookSchema>;

export const keptLook = kept<Look>("nightjar.look.v1", lookSchema, {
  palette: "amber",
  scanlines: false,
  tint: true,
});
