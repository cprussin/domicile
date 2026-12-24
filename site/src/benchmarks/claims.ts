// The site's performance claims, each made only when the night clearly
// shows it (see `clearWin`).

import type { Measure } from "./compare";
import { clearWin, timesBetter } from "./compare";

/** How much faster a browser opens on Domicile, if clearly and at least 1.1× faster. */
export const browserClaim = (measure: Measure): string | undefined => {
  const factor = clearWin(measure);
  return factor === undefined || factor < 1.1
    ? undefined
    : // Mostly because the engine is already running (the summary calls this
      // measure by design), so the claim says so.
      `Your browser opens ${timesBetter(factor)} faster than on Sway, Hyprland, GNOME or Plasma. No wonder: it was already running. It's the desktop.`;
};

/** How much less memory Domicile uses, if clearly less. */
export const memoryClaim = (measure: Measure): string | undefined => {
  const factor = clearWin(measure);
  return factor === undefined
    ? undefined
    : `${Math.floor((1 - 1 / factor) * 100).toString()}% less memory than the lightest of Sway, Hyprland, GNOME and Plasma, with the same apps open.`;
};
