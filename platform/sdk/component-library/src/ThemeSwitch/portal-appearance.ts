// An app module's page follows the config's accent, contrast and motion. An
// app hears no desktop events, so they are read over D-Bus from the
// compositor's Settings portal backend. A shell calls `applyAppearance` with
// `domicile.appearance` instead. See docs/BUILD-AN-APP.md.

import type { Result } from "@cprussin/option-result";
import type { Appearance } from "@domicile-desktop/sdk/desktop/appearance";
import type { Logger } from "@domicile-desktop/sdk/logger";
import { logger } from "@domicile-desktop/sdk/logger";
import type { PortalAppearanceDesktop } from "@domicile-desktop/sdk/portal-appearance";
import {
  readPortalAppearance,
  watchPortalAppearance,
} from "@domicile-desktop/sdk/portal-appearance";
import type { SystemError } from "@domicile-desktop/sdk/system";

import { applyAppearance } from "./appearance";

/**
 * Applies the desktop's appearance to `root`, and again on each change.
 * Await it before mounting, so the first paint has the desktop's look. A read
 * that fails is logged, and the page keeps the look it has.
 *
 * @returns once the first read is applied or has failed: a function that
 *   stops following.
 */
export const followPortalAppearance = async (
  domicile: PortalAppearanceDesktop,
  root: HTMLElement = document.documentElement,
  log: Logger = logger("portals"),
): Promise<() => void> => {
  const apply = (read: Result<Appearance, SystemError>) => {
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
  };
  apply(await readPortalAppearance(domicile));
  return watchPortalAppearance(domicile, apply);
};
