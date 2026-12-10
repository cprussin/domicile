// An app module's page follows the config's accent, contrast and motion, read
// over D-Bus from the compositor's Settings portal backend, which serves the
// keys GTK, Qt and Electron read through the portal: an app hears no desktop
// events. A shell calls `applyAppearance` with `domicile.appearance` instead.
// See docs/BUILD-AN-APP.md.

import type { Logger } from "@domicile-desktop/sdk/logger";
import { logger } from "@domicile-desktop/sdk/logger";
import type { PortalAppearanceDesktop } from "@domicile-desktop/sdk/portal-appearance";
import { watchPortalAppearance } from "@domicile-desktop/sdk/portal-appearance";

import { applyAppearance } from "./appearance";

/**
 * Applies the desktop's appearance to `root` now and on each change, until
 * the returned function is called. An appearance the portal cannot give is
 * logged, and the page keeps the look it has: the stock accent, normal
 * contrast and full motion until a read succeeds.
 */
export const followPortalAppearance = (
  domicile: PortalAppearanceDesktop,
  root: HTMLElement = document.documentElement,
  watch: typeof watchPortalAppearance = watchPortalAppearance,
  log: Logger = logger("portals"),
): (() => void) =>
  watch(domicile, (read) => {
    read.match({
      Err: (error) => {
        log.error(
          "Could not read the desktop's appearance; keeping the page's look",
          error,
        );
      },
      Ok: (appearance) => {
        applyAppearance(appearance, root);
      },
    });
  });
