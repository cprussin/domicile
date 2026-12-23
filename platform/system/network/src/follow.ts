// The loop each watch runs: listen, read, then read again on each signal that
// can change what was read, and after the service or the compositor restarts.

import type { Result } from "@cprussin/option-result";
import { Err } from "@cprussin/option-result";
import type {
  Reading,
  ServiceHeard,
} from "@domicile-desktop/sdk/desktop/dbus-properties";
import {
  matchService,
  rereadService,
} from "@domicile-desktop/sdk/desktop/dbus-properties";
import type { Logger } from "@domicile-desktop/sdk/logger";
import { logger } from "@domicile-desktop/sdk/logger";
import type { DbusMatch, SystemError } from "@domicile-desktop/sdk/system";
import { WatchState } from "@domicile-desktop/sdk/system";

import type { NetworkDesktop } from "./network-state";

/** Where a read that throws is logged. */
type ReadLog = Pick<Logger, "error">;

/** One service's signals. */
type ServiceMatch = DbusMatch & { sender: string };

/**
 * Calls `onValue` with what `read` finds now and after each signal that
 * matters, or the error when the service stops, and returns a function that
 * stops watching.
 */
export const followBus = <T extends NonNullable<unknown>>(
  domicile: NetworkDesktop,
  match: ServiceMatch,
  read: () => Promise<Reading<T>>,
  onValue: (value: Result<T, SystemError>) => void,
  log: ReadLog = logger("network"),
): (() => void) => {
  const watch = new WatchState<ServiceHeard>();
  const report = (value: Result<T, SystemError>) => {
    if (!watch.stopped) {
      onValue(value);
    }
  };
  follow(domicile, match, read, watch, report, log).catch((error: unknown) => {
    // biome-ignore lint/suspicious/noConsole: surfacing a background failure
    console.error("Failed to watch the network", error);
  });
  return () => {
    watch.stop();
  };
};

const follow = async <T extends NonNullable<unknown>>(
  domicile: NetworkDesktop,
  match: ServiceMatch,
  read: () => Promise<Reading<T>>,
  watch: WatchState<ServiceHeard>,
  report: (value: Result<T, SystemError>) => void,
  log: ReadLog,
): Promise<void> => {
  const matched = await matchService(domicile.dbus, match);
  await matched.match({
    Err: (error) => {
      report(Err(error));
      return Promise.resolve();
    },
    Ok: async (listening) => {
      watch.listen(listening);
      await rereadService(listening, read, report, (error) => {
        log.error("Failed to read the network", error);
      });
      const ended = await listening.ended;
      ended.match({
        Err: (error) => {
          report(Err(error));
        },
        Ok: () => {
          /* stopped by the caller */
        },
      });
    },
  });
};
