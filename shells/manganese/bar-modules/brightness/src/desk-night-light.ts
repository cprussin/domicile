import { perDesktop } from "@domicile-desktop/sdk/per-desktop";

import { everyInterval } from "./every";
import { nightLight } from "./night-light";
import { storedOverride, storeOverride } from "./night-light-override";

/** The night light, shared by the desktop that runs it and every bar. */
export const deskNightLight = perDesktop((domicile) => {
  const light = nightLight({
    every: everyInterval,
    now: () => new Date(),
    store: storeOverride,
    stored: storedOverride,
    tint: (kelvin) => domicile.displays.setColorTemperature(kelvin),
  });
  domicile.on("compositorreplaced", light.tintAgain);
  return light;
});
