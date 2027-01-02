import { useEffect, useState } from "react";

import type { Report } from "./config-editor";
import type { InstalledElectronApp, SettingsHost } from "./host";

/** The installed Electron apps; none until the host says. */
export const useElectronApps = (
  host: SettingsHost,
  report: Report,
): readonly InstalledElectronApp[] => {
  const [apps, setApps] = useState<readonly InstalledElectronApp[]>([]);

  useEffect(() => {
    host.electronApps().then(setApps, report("Couldn't list your apps"));
  }, [host, report]);

  return apps;
};
