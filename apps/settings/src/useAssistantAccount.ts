import { useCallback } from "react";

import type { Report } from "./config-editor";
import type { SettingsHost } from "./host";
import { useReadAgain } from "./useReadAgain";

/**
 * The assistant's sign-in, read again every few seconds and after a sign-out.
 * `read` is `undefined` until the first answer.
 */
export const useAssistantAccount = (host: SettingsHost, report: Report) => {
  const { answer, failure, reload } = useReadAgain(host.assistantAccount);

  const signOut = useCallback(() => {
    host
      .signOutAssistant()
      .then(reload, report("Couldn't sign the assistant out"));
  }, [host, reload, report]);

  return { failure, read: answer, signOut };
};
