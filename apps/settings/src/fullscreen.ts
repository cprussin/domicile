import { logger } from "@domicile-desktop/sdk/logger";

const log = logger("settings");

/** Whether the app has the whole screen, by its own doing or the shell's. */
export const fillsScreen = (): boolean =>
  document.fullscreenElement !== null || innerHeight >= screen.height;

/** Has the app fill the screen, which the browser allows for a click. */
export const fillScreen = () => {
  document.documentElement.requestFullscreen().catch((error: unknown) => {
    log.warn("setup runs in its window", error);
  });
};

/** Ends {@link fillScreen}. */
export const leaveFullscreen = () => {
  if (document.fullscreenElement !== null) {
    document.exitFullscreen().catch((error: unknown) => {
      log.warn("Settings stays full screen", error);
    });
  }
};
