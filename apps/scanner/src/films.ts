// Film stocks the user saved: each keeps the tint of its clear film and the
// tones set for it, so every frame of a roll comes out alike.

import { z } from "zod";

import type { Histogram } from "./scanner-service";
import type { Settings } from "./settings";
import { DOCUMENT, settingsSchema } from "./settings";
import type { Color } from "./tone-picker";
import { pickedLevels } from "./tone-picker";

const { film, levels } = settingsSchema.shape;

export const filmSchema = z.object({
  id: z.string(),
  kind: film,
  levels,
  name: z.string(),
});

export type Film = z.output<typeof filmSchema>;

/** The settings that scan `film`. Fixing each frame alone would undo them. */
export const filmSettings = ({
  id,
  levels: tones,
}: Film): Partial<Settings> => ({ fix: false, levels: tones, stock: id });

/** The settings that scan any film, each frame fixed alone. */
export const NO_FILM: Partial<Settings> = {
  fix: true,
  levels: DOCUMENT.levels,
  stock: undefined,
};

/** The share of a frame that may be past its darkest or lightest tone. */
const PAST = 0.002;

/**
 * The levels for a film whose clear part is `clear`, both that and a frame's
 * `histogram` as seen with no levels. Clear film is a negative's black and a
 * slide's white; the frame says where the other end is.
 */
export const filmLevels = (
  kind: Film["kind"],
  clear: Color,
  histogram: Histogram,
): Settings["levels"] => {
  const ends =
    kind === "slide"
      ? (["white", "black"] as const)
      : (["black", "white"] as const);
  return pickedLevels(
    pickedLevels(DOCUMENT.levels, "all", ends[0], clear),
    "all",
    ends[1],
    {
      blue: endOf(histogram.blue, ends[1]),
      green: endOf(histogram.green, ends[1]),
      red: endOf(histogram.red, ends[1]),
    },
  );
};

/** Where a channel's tones end, from 0 to 1. */
const endOf = (bins: readonly number[], end: "black" | "white"): number => {
  const from = end === "white" ? bins.toReversed() : bins;
  const past = bins.reduce((sum, count) => sum + count, 0) * PAST;
  let seen = 0;
  const at = from.findIndex((count) => {
    seen += count;
    return seen > past;
  });
  const share = Math.max(0, at) / (bins.length - 1);
  return end === "white" ? 1 - share : share;
};
