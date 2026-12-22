import { useEffect, useState } from "react";

import type { Report } from "./config-editor";
import type { InstalledThemes, SettingsHost } from "./host";

/** The installed icon and cursor themes; none until the host says. */
export const useThemes = (
  host: SettingsHost,
  report: Report,
): InstalledThemes => {
  const [themes, setThemes] = useState<InstalledThemes>({
    cursors: [],
    icons: [],
  });

  useEffect(() => {
    host.themes().then(setThemes, report("Couldn't list your themes"));
  }, [host, report]);

  return themes;
};
