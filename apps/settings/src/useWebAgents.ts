import { useCallback, useEffect, useRef, useState } from "react";

import type { Report } from "./config-editor";
import type { SettingsHost, WebAgents } from "./host";

/** How often it is read again while shown: the address gets ready. */
const EVERY_MS = 3000;

/**
 * Agents on the web, read again every few seconds and after each sign-out.
 */
export const useWebAgents = (
  host: Pick<SettingsHost, "retryWebAgents" | "signOutWebAgent" | "webAgents">,
  report: Report,
) => {
  const [webAgents, setWebAgents] = useState<WebAgents | undefined>(undefined);
  // Said once until a read works again, not every few seconds.
  const failing = useRef(false);

  const reload = useCallback(() => {
    host.webAgents().then(
      (read) => {
        failing.current = false;
        setWebAgents(read);
      },
      (error: unknown) => {
        if (!failing.current) {
          failing.current = true;
          report("Couldn't read agents on the web")(error);
        }
      },
    );
  }, [host, report]);

  useEffect(() => {
    reload();
    const reading = setInterval(reload, EVERY_MS);
    return () => {
      clearInterval(reading);
    };
  }, [reload]);

  const signOut = useCallback(
    (client: string, name: string) => {
      host
        .signOutWebAgent(client)
        .then(reload, report(`Couldn't sign ${name} out`));
    },
    [host, reload, report],
  );

  const retry = useCallback(() => {
    host
      .retryWebAgents()
      .then(reload, report("Couldn't ask your desktop to try again"));
  }, [host, reload, report]);

  return { retry, signOut, webAgents };
};
