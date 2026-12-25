// The applications a launcher lists.

import { logger } from "@domicile-desktop/sdk/logger";
import type { InstalledApp } from "@domicile-desktop/sdk/system";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { installedApps } from "@domicile-desktop/system-apps/installed";
import { useEffect, useState } from "react";

const log = logger("showcase");

/** By name, read again each time `wanted` turns on. */
export const useInstalledApps = (wanted: boolean): readonly InstalledApp[] => {
  const domicile = useDomicile();
  const [apps, setApps] = useState<readonly InstalledApp[]>([]);
  useEffect(() => {
    if (wanted) {
      installedApps(domicile)
        .then((result) => {
          result.match({
            Err: (error) => {
              log.error("cannot list the applications", error);
            },
            Ok: (listed) => {
              setApps(listed.toSorted((a, b) => a.name.localeCompare(b.name)));
            },
          });
        })
        .catch((error: unknown) => {
          log.error("cannot list the applications", error);
        });
    }
  }, [domicile, wanted]);
  return apps;
};
