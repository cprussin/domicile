// What the service does to a scanned page to make it as the settings ask.

import type { FoundArea } from "./scanner-service";
import type { Recipe } from "./scanner-wire-types";
import type { Settings } from "./settings";

/** The recipe for the part of a scan in `area`, scanned at `dpi`. */
export const recipeFor = (
  settings: Settings,
  dpi: number,
  area: FoundArea | undefined,
): Recipe => ({
  area,
  black_below: settings.blackBelow,
  brightness: settings.brightness,
  colors:
    isFilm(settings, "gray_negative") && settings.colors === "color"
      ? "gray"
      : settings.colors,
  contrast: settings.contrast,
  deep: settings.deep,
  dither: settings.dither,
  dots_per_inch: DOTS_PER_INCH[settings.dots],
  dpi,
  even_fold: settings.evenFold,
  fix: settings.fix ? settings.subject : "off",
  grain: settings.source === "film" ? settings.grain : 0,
  hue: settings.hue,
  intent: settings.intent,
  leave_out: settings.leaveOut,
  levels: settings.levels,
  match_black: settings.matchBlack,
  mirror: settings.mirror,
  negative:
    settings.invert !==
    (isFilm(settings, "negative") || isFilm(settings, "gray_negative")),
  profile: settings.profile,
  saturation: settings.saturation,
  sharpen: settings.sharpen,
  soften: settings.soften,
  specks: settings.specks,
  // The page is turned by its text once it is made.
  turns: settings.turns === "text" ? "none" : settings.turns,
  whiten_edges: settings.whitenEdges,
});

/**
 * The recipe that changes nothing but cuts `area` out of a page, and shows it
 * turned.
 */
export const cutRecipe = (
  dpi: number,
  deep: boolean,
  { area, turns = "none" }: Pick<Recipe, "area" | "turns">,
): Recipe => ({ area, colors: "color", deep, dpi, fix: "off", turns });

const isFilm = ({ film, source }: Settings, kind: Settings["film"]): boolean =>
  source === "film" && film === kind;

/** How fine each kind of print's dots are. */
const DOTS_PER_INCH: Record<Settings["dots"], number> = {
  art: 175,
  magazine: 133,
  newspaper: 85,
  off: 0,
};
