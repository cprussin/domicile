import { useCallback, useEffect, useState } from "react";

import type { Report } from "./config-editor";
import type { KnownShell, SettingsHost, ShellPermissionChange } from "./host";

/** The shells the desktop knows, listed again after each change and on focus. */
export const useShells = (host: SettingsHost, report: Report) => {
  const [shells, setShells] = useState<KnownShell[] | undefined>(undefined);
  const [failure, setFailure] = useState<unknown>(undefined);

  const reload = useCallback(() => {
    host.shells().then(
      (listed) => {
        setShells(listed);
        setFailure(undefined);
      },
      (error: unknown) => {
        setFailure(error);
      },
    );
  }, [host]);

  // The user answers what a shell asks, and leaves or keeps one, on Domicile's
  // own screen and card, which take the focus.
  useEffect(() => {
    reload();
    window.addEventListener("focus", reload);
    return () => {
      window.removeEventListener("focus", reload);
    };
  }, [reload]);

  const set = useCallback(
    (change: ShellPermissionChange) => {
      // One that could not be saved still holds, so it is listed again too.
      host
        .setShellPermission(change)
        .catch(report("Couldn't save the change"))
        .then(reload, reload);
    },
    [host, reload, report],
  );

  return { failure, set, shells };
};
