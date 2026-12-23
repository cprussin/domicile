import { useCallback, useEffect, useState } from "react";

import type { Report } from "./config-editor";
import type { EngineFlagChoice, EngineFlags, SettingsHost } from "./host";

/** Chromium's flags, listed again after each change. */
export const useEngineFlags = (host: SettingsHost, report: Report) => {
  const [listed, setListed] = useState<EngineFlags | undefined>(undefined);
  const [failure, setFailure] = useState<unknown>(undefined);

  const reload = useCallback(() => {
    host.engineFlags().then(
      (flags) => {
        setListed(flags);
        setFailure(undefined);
      },
      (error: unknown) => {
        setFailure(error);
      },
    );
  }, [host]);

  useEffect(() => {
    reload();
  }, [reload]);

  const choose = useCallback(
    (choice: EngineFlagChoice) => {
      host
        .setEngineFlag(choice)
        .then(reload, report("Couldn't change the flag"));
    },
    [host, reload, report],
  );

  const resetAll = useCallback(() => {
    host.resetEngineFlags().then(reload, report("Couldn't reset the flags"));
  }, [host, reload, report]);

  const restart = useCallback(() => {
    host.restartEngine().catch(report("Couldn't restart the browser"));
  }, [host, report]);

  return { choose, failure, listed, resetAll, restart };
};
