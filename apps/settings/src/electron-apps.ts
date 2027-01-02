// Which Electron apps run on the desktop's browser: every one that can,
// except those `electron.except` names, and those `electron.apps` names.

import type { Settings } from "./config-schema";
import type { InstalledElectronApp } from "./host";

type ElectronSettings = Settings["electron"];

/** Whether `app` runs on the desktop's browser under `settings`. */
export const isSharing = (
  app: InstalledElectronApp,
  settings: ElectronSettings,
): boolean =>
  settings.apps.some(names(app)) ||
  (app.can_run && !settings.except.some(names(app)));

/**
 * `electron` with `app` on the desktop's browser or off it, or `undefined`
 * once nothing differs from the default.
 */
export const withSharing = (
  app: InstalledElectronApp,
  settings: ElectronSettings,
  share: boolean,
): Partial<ElectronSettings> | undefined => {
  const named = names(app);
  const [id] = app.ids;
  if (id === undefined) {
    throw new Error(`${app.name} has no desktop file id`);
  } else {
    const apps = settings.apps.filter((other) => !named(other));
    const except = settings.except.filter((other) => !named(other));
    if (share && !app.can_run) {
      apps.push(id);
    } else if (!share && app.can_run) {
      except.push(id);
    }
    return apps.length === 0 && except.length === 0
      ? undefined
      : {
          ...(apps.length > 0 && { apps }),
          ...(except.length > 0 && { except }),
        };
  }
};

/** Whether an id, with or without `.desktop`, is one of `app`'s. */
const names =
  ({ ids }: InstalledElectronApp) =>
  (id: string): boolean =>
    ids.includes(id.endsWith(".desktop") ? id : `${id}.desktop`);
