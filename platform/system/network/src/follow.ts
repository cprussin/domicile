// The loop each watch runs: listen, read, then read again on each signal that
// can change what was read, and after a compositor restart.

import type { Result } from "@cprussin/option-result";
import { Err } from "@cprussin/option-result";
import type { Logger } from "@domicile-desktop/sdk/logger";
import { logger } from "@domicile-desktop/sdk/logger";
import type {
  DbusMatch,
  DbusSignal,
  Listened,
  Listening,
  SystemError,
} from "@domicile-desktop/sdk/system";
import { ListenedKind, WatchState } from "@domicile-desktop/sdk/system";

import type { NetworkDesktop } from "./network-state";

/** Where a read that throws is logged. */
type ReadLog = Pick<Logger, "error">;

/** What one read found, and which signals can change it. */
export type Reading<T extends NonNullable<unknown>> = {
  value: Result<T, SystemError>;
  matters: (signal: DbusSignal) => boolean;
};

/**
 * Calls `onValue` with what `read` finds now and after each signal that
 * matters, and returns a function that stops watching.
 */
export const followBus = <T extends NonNullable<unknown>>(
  domicile: NetworkDesktop,
  match: DbusMatch,
  read: () => Promise<Reading<T>>,
  onValue: (value: Result<T, SystemError>) => void,
  log: ReadLog = logger("network"),
): (() => void) => {
  const watch = new WatchState<Listened<DbusSignal>>();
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
  match: DbusMatch,
  read: () => Promise<Reading<T>>,
  watch: WatchState<Listened<DbusSignal>>,
  report: (value: Result<T, SystemError>) => void,
  log: ReadLog,
): Promise<void> => {
  const matched = await domicile.dbus.match(match);
  await matched.match({
    Err: (error) => {
      report(Err(error));
      return Promise.resolve();
    },
    Ok: async (listening) => {
      watch.listen(listening);
      await changes(listening, read, report, log);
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

/**
 * Read now, and again on each signal that matters to the last read and after
 * a compositor restart. Signals heard during a read make one more read.
 */
const changes = async <T extends NonNullable<unknown>>(
  listening: Listening<Listened<DbusSignal>>,
  read: () => Promise<Reading<T>>,
  report: (value: Result<T, SystemError>) => void,
  log: ReadLog,
): Promise<void> => {
  const reader = listening.items.getReader();
  const reads = rereading(read, report, log);
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    reads.hear(next.value);
  }
  await reads.settled();
};

/**
 * Reads now, then again for what `hear` is given, one read at a time. A read
 * that throws is logged, and the next signal that matters reads again.
 * `settled` resolves once no read is running.
 */
const rereading = <T extends NonNullable<unknown>>(
  read: () => Promise<Reading<T>>,
  report: (value: Result<T, SystemError>) => void,
  log: ReadLog,
) => {
  const state: {
    heard: Listened<DbusSignal>[];
    matters: (signal: DbusSignal) => boolean;
    reading: Promise<void> | undefined;
  } = {
    heard: [],
    // Until a read says what matters, any signal may.
    matters: () => true,
    reading: undefined,
  };
  const canChange = (heard: Listened<DbusSignal>) =>
    heard.kind === ListenedKind.Missed || state.matters(heard.item);
  const run = async () => {
    do {
      state.heard = [];
      try {
        const { matters, value } = await read();
        state.matters = matters;
        report(value);
      } catch (error) {
        log.error("Failed to read the network", error);
      }
    } while (state.heard.some(canChange));
    state.reading = undefined;
  };
  state.reading = run();
  return {
    hear: (heard: Listened<DbusSignal>) => {
      if (state.reading !== undefined) {
        state.heard.push(heard);
      } else if (canChange(heard)) {
        state.reading = run();
      }
    },
    settled: () => state.reading,
  };
};
