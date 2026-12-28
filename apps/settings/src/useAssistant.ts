import { useCallback } from "react";

import type { Report } from "./config-editor";
import type { AssistantProvider, SettingsHost } from "./host";
import { useReadAgain } from "./useReadAgain";

/**
 * The assistant's sign-in and API keys, read again every few seconds and after
 * each change. `read` is `undefined` until the first answer.
 */
export const useAssistant = (host: SettingsHost, report: Report) => {
  const { answer, failure, reload } = useReadAgain(host.assistant);

  const signOut = useCallback(() => {
    host
      .signOutAssistant()
      .then(reload, report("Couldn't sign the assistant out"));
  }, [host, reload, report]);

  const setKey = useCallback(
    (provider: AssistantProvider, key: string | undefined) => {
      host
        .setAssistantKey(provider, key)
        .then(
          reload,
          report(
            key === undefined
              ? "Couldn't remove the key"
              : "Couldn't add the key",
          ),
        );
    },
    [host, reload, report],
  );

  return { failure, read: answer, setKey, signOut };
};
