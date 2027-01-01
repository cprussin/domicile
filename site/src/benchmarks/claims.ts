// The site's performance claims, each made only when the night clearly
// shows it (see `clearWin`).

import type { Measure } from "./compare";
import { clearWin, timesBetter } from "./compare";
import { DESKTOPS } from "./format";

/** The other desktops `measure` has numbers for, by name: "Sway, GNOME". */
const rivalsOf = (measure: Measure, last: "and" | "or"): string => {
  const names = (["sway", "hyprland", "gnome", "plasma"] as const)
    .filter((id) => measure.values[id] !== undefined)
    .map((id) => DESKTOPS.find((desktop) => desktop.id === id)?.name ?? id);
  return `${names.slice(0, -1).join(", ")} ${last} ${names.at(-1)}`;
};

/** How much faster a browser opens on Domicile, if clearly and at least 1.1× faster. */
export const browserClaim = (measure: Measure): string | undefined => {
  const factor = clearWin(measure);
  return factor === undefined || factor < 1.1
    ? undefined
    : // Mostly because the engine is already running (the summary calls this
      // measure by design), so the claim says so.
      `Your browser opens ${timesBetter(factor)} faster than on ${rivalsOf(measure, "or")}. No wonder: it was already running. It's the desktop.`;
};

/** How much less memory Domicile uses, if clearly less. */
export const memoryClaim = (measure: Measure): string | undefined => {
  const factor = clearWin(measure);
  return factor === undefined
    ? undefined
    : `${Math.floor((1 - 1 / factor) * 100).toString()}% less memory than the lightest of ${rivalsOf(measure, "and")}, with the same apps open.`;
};
