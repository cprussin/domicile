import type { Option } from "@cprussin/option-result";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { eachOf } from "@domicile-desktop/sdk/streams";
import type { Listening } from "@domicile-desktop/sdk/system";
import type { Battery } from "./battery";
import { watchBattery as watchUPower } from "./battery";

/** Injectable so tests can drive their own library, wait less and see failures. */
type Dependencies = {
  fail?: (error: unknown) => void;
  timing?: Timing;
  watch?: typeof watchUPower;
};

/** How long after a failed watch to try again: doubling, from one to the other. */
type Timing = { retryMs: number; retryMaxMs: number };

const TIMING: Timing = { retryMaxMs: 60_000, retryMs: 2000 };

/**
 * Watches the battery through UPower: calls `onReading` with the current
 * reading and each change, and returns a function that stops watching.
 *
 * Tries again while UPower or the system bus isn't there, so the battery
 * appears once they start. Calls `fail` once each time they go missing.
 */
export const followBattery = (
  domicile: Domicile,
  onReading: (reading: Option<Battery>) => void,
  {
    fail = logFailure,
    timing = TIMING,
    watch = watchUPower,
  }: Dependencies = {},
): (() => void) => {
  const stopping = new AbortController();
  const { signal } = stopping;
  const state = { failing: false, retryMs: timing.retryMs };

  const told = (reading: Option<Battery>) => {
    if (!signal.aborted) {
      state.failing = false;
      state.retryMs = timing.retryMs;
      onReading(reading);
    }
  };

  const keepWatching = async (): Promise<void> => {
    while (!signal.aborted) {
      try {
        await (await watch(domicile)).match({
          Err: (error) => Promise.reject(error),
          Ok: (battery) => follow(battery, told, signal),
        });
        return;
      } catch (error) {
        if (!signal.aborted && !state.failing) {
          state.failing = true;
          fail(error);
        }
      }
      const waitMs = state.retryMs;
      state.retryMs = Math.min(waitMs * 2, timing.retryMaxMs);
      await sleep(waitMs, signal);
    }
  };

  void keepWatching();
  return () => {
    stopping.abort();
  };
};

/**
 * Hands each reading to `onReading` until `signal` stops it. Rejects with why
 * the watch broke, if it does.
 */
const follow = async (
  battery: Listening<Option<Battery>>,
  onReading: (reading: Option<Battery>) => void,
  signal: AbortSignal,
): Promise<void> => {
  if (signal.aborted) {
    battery.stop();
  } else {
    signal.addEventListener("abort", battery.stop);
    try {
      await Promise.all([
        battery.ended.then((ended) =>
          ended.match({
            Err: (error) => Promise.reject(error),
            Ok: () => Promise.resolve(),
          }),
        ),
        eachOf(battery.items, onReading),
      ]);
    } catch (error) {
      // A read that failed leaves the signals still heard.
      battery.stop();
      throw error;
    } finally {
      signal.removeEventListener("abort", battery.stop);
    }
  }
};

/** Resolves after `ms`, or at once when `signal` aborts. */
const sleep = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });

const logFailure = (error: unknown) => {
  // biome-ignore lint/suspicious/noConsole: the bar shows no battery, and this says why
  console.error("system-battery: no battery reading", error);
};
