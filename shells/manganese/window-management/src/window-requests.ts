// Clients' maximize and fullscreen requests, which the compositor reports and
// the shell grants. See docs/WRITING-A-SHELL.md.

import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { logger } from "@domicile-desktop/sdk/logger";
import { eachOf } from "@domicile-desktop/sdk/streams";
import type { Listening } from "@domicile-desktop/sdk/system";
import type { WindowRequest } from "@domicile-desktop/sdk/window-state";

const log = logger("windows");

/**
 * Call `onRequest` with each window request a client makes, until `stop`. A
 * stop before listening starts ends it once it does.
 */
export const hearWindowRequests = (
  domicile: Domicile,
  onRequest: (request: WindowRequest) => void,
): { stop: () => void } => {
  const state: {
    stopped: boolean;
    listening: Listening<WindowRequest> | undefined;
  } = { listening: undefined, stopped: false };
  domicile.windows
    .requests()
    .then((result) => {
      result.match({
        Err: report,
        Ok: (listening) => {
          if (state.stopped) {
            listening.stop();
          } else {
            state.listening = listening;
          }
          eachOf(listening.items, onRequest).catch(report);
        },
      });
    })
    .catch(report);
  return {
    stop: () => {
      state.stopped = true;
      state.listening?.stop();
    },
  };
};

const report = (error: unknown): void => {
  log.error("this page cannot hear window requests", error);
};
