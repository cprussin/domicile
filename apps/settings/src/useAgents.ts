import { useCallback } from "react";

import type { Report } from "./config-editor";
import type { SettingsHost } from "./host";
import { useReadAgain } from "./useReadAgain";

/**
 * The agents in now and remembered, read again every few seconds and after
 * each stop or forget.
 */
export const useAgents = (host: SettingsHost, report: Report) => {
  const { answer, failure, reload } = useReadAgain(host.agents);

  const stop = useCallback(
    (session: number, agent: string) => {
      host.stopAgent(session).then(reload, report(`Couldn't stop ${agent}`));
    },
    [host, reload, report],
  );

  const forget = useCallback(
    (agent: string) => {
      host.forgetAgent(agent).then(reload, report(`Couldn't forget ${agent}`));
    },
    [host, reload, report],
  );

  return { agents: answer?.value, failure, forget, stop };
};
