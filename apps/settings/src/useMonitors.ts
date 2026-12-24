import { useEffect, useState } from "react";

import type { Report } from "./config-editor";
import type { Monitor, SettingsHost } from "./host";

/**
 * The lit monitors, or `undefined` until the desktop says. Asked again on
 * every change the host pushes, as when one is plugged in.
 */
export const useMonitors = (host: SettingsHost, report: Report) => {
  const [monitors, setMonitors] = useState<Monitor[] | undefined>(undefined);

  useEffect(() => {
    const reload = () => {
      host
        .monitors()
        .then(setMonitors, report("Couldn't check which monitors show HDR"));
    };
    reload();
    return host.onChange(reload);
  }, [host, report]);

  return monitors;
};
