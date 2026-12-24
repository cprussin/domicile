import { useCallback, useState } from "react";

import type { Report } from "./config-editor";
import type { SettingsHost, SitePermission, SiteSettings } from "./host";
import { resetSite } from "./site-groups";
import { useReadOnFocus } from "./useReadOnFocus";

/**
 * The engine's site settings, listed again after each change and as the window
 * gains focus.
 */
export const useSiteSettings = (host: SettingsHost, report: Report) => {
  const [settings, setSettings] = useState<SiteSettings | undefined>(undefined);
  const [failure, setFailure] = useState<unknown>(undefined);

  const reload = useCallback(() => {
    host.sitePermissions().then(
      (listed) => {
        setSettings(listed);
        setFailure(undefined);
      },
      (error: unknown) => {
        setFailure(error);
      },
    );
  }, [host]);

  useReadOnFocus(reload);

  const set = useCallback(
    (site: SitePermission) => {
      host
        .setSitePermission(site)
        .then(reload, report("Couldn't change the site's permission"));
    },
    [host, reload, report],
  );

  // Of the settings listed now, not those shown: a browser window may have
  // given the site another since. Listed again even if refused, as the
  // desktop may have removed some.
  const remove = useCallback(
    (origin: string) => {
      host
        .sitePermissions()
        .then((listed) =>
          Promise.all(
            resetSite(listed, origin).map((site) =>
              host.setSitePermission(site),
            ),
          ),
        )
        .finally(reload)
        .catch(report("Couldn't remove the site"));
    },
    [host, reload, report],
  );

  return { failure, remove, set, settings };
};
