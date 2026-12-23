import { describe, expect, it } from "bun:test";
import type { Option, Result } from "@cprussin/option-result";
import { Err, None, Ok, Some } from "@cprussin/option-result";
import { FakeDomicileHost } from "@domicile-desktop/sdk/fake-host";
import type { Listening, SystemError } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import type { Battery } from "./battery";

import { followBattery } from "./follow-battery";

type Watched = Result<Listening<Option<Battery>>, SystemError>;

/**
 * A battery library that answers each watch with the next of `answers`, and
 * counts the watches it was asked for and stopped.
 */
const library = (...answers: Watched[]) => {
  const counts = { started: 0 };
  return {
    counts,
    watch: () => {
      const answer = answers[counts.started];
      counts.started += 1;
      if (answer === undefined) {
        throw new Error("test: watched more often than expected");
      } else {
        return Promise.resolve(answer);
      }
    },
  };
};

/** A watch whose readings are `readings` and whose stops are counted. */
const watching = (
  readings: readonly Option<Battery>[],
  ended: Promise<Result<"stopped", SystemError>> = new Promise(() => undefined),
) => {
  const stops = { count: 0 };
  const listening: Listening<Option<Battery>> = {
    ended,
    items: new ReadableStream({
      start: (controller) => {
        for (const reading of readings) {
          controller.enqueue(reading);
        }
      },
    }),
    stop: () => {
      stops.count += 1;
    },
  };
  return {
    answer: Ok<Listening<Option<Battery>>, SystemError>(listening),
    listening,
    stops,
  };
};

const MISSING: SystemError = {
  kind: SystemErrorKind.Dbus,
  message: "org.freedesktop.DBus.Error.ServiceUnknown",
};

/** Long enough that a stopped watch is seen to try no more. */
const SOON = { retryMaxMs: 5, retryMs: 5 };

const neverFails = (error: unknown) => {
  throw new Error(`test: the battery failed: ${String(error)}`);
};

/** Let the library's promises settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("followBattery", () => {
  it("reports each reading the library gives", async () => {
    const half = Some({ charge: 0.5, charging: false });
    const battery = library(watching([half, None()]).answer);
    const readings: Option<Battery>[] = [];

    await new Promise<void>((resolve) => {
      followBattery(
        new FakeDomicileHost().domicile,
        (reading) => {
          readings.push(reading);
          if (readings.length === 2) {
            resolve();
          }
        },
        { fail: neverFails, watch: battery.watch },
      );
    });

    expect(readings).toStrictEqual([half, None()]);
  });

  it("stops the library's watch when stopped", async () => {
    const watch = watching([]);
    const stop = followBattery(
      new FakeDomicileHost().domicile,
      () => undefined,
      {
        fail: neverFails,
        watch: library(watch.answer).watch,
      },
    );
    await settle();

    stop();

    expect(watch.stops.count).toBe(1);
  });

  it("stops a watch that starts after it was stopped", async () => {
    const watch = watching([]);

    followBattery(new FakeDomicileHost().domicile, () => undefined, {
      fail: neverFails,
      watch: library(watch.answer).watch,
    })();
    await settle();

    expect(watch.stops.count).toBe(1);
  });

  it("tries again until UPower answers, and says once that it is missing", async () => {
    const half = Some({ charge: 0.5, charging: false });
    const failures: unknown[] = [];
    const { promise: read, resolve } = Promise.withResolvers<Option<Battery>>();

    const stop = followBattery(new FakeDomicileHost().domicile, resolve, {
      fail: (error) => failures.push(error),
      timing: SOON,
      watch: library(Err(MISSING), Err(MISSING), watching([half]).answer).watch,
    });

    expect(await read).toStrictEqual(half);
    expect(failures).toStrictEqual([MISSING]);
    stop();
  });

  it("watches again after the watch or a reading breaks", async () => {
    const half = Some({ charge: 0.5, charging: false });
    const failures: unknown[] = [];
    const { promise: read, resolve } = Promise.withResolvers<Option<Battery>>();
    const unreadable = watching([]);
    unreadable.listening.items = new ReadableStream({
      start: (controller) => {
        controller.error(MISSING);
      },
    });

    const stop = followBattery(new FakeDomicileHost().domicile, resolve, {
      fail: (error) => failures.push(error),
      timing: SOON,
      watch: library(
        watching([], Promise.resolve(Err(MISSING))).answer,
        unreadable.answer,
        watching([half]).answer,
      ).watch,
    });

    expect(await read).toStrictEqual(half);
    expect(failures).toStrictEqual([MISSING]);
    expect(unreadable.stops.count).toBe(1);
    stop();
  });

  it("waits longer after each try, up to the longest wait", async () => {
    const waits: number[] = [];
    const tried = { at: performance.now() };
    const { promise: enough, resolve } = Promise.withResolvers<undefined>();

    const stop = followBattery(
      new FakeDomicileHost().domicile,
      () => undefined,
      {
        fail: () => undefined,
        timing: { retryMaxMs: 40, retryMs: 20 },
        watch: () => {
          const now = performance.now();
          waits.push(now - tried.at);
          tried.at = now;
          if (waits.length === 4) {
            resolve(undefined);
          }
          return Promise.resolve(Err(MISSING));
        },
      },
    );
    await enough;
    stop();

    // Timers fire late, never early, but for a millisecond's rounding.
    expect(waits[1]).toBeGreaterThan(18);
    expect(waits[2]).toBeGreaterThan(38);
    expect(waits[3]).toBeGreaterThan(38);
  });

  it("tries no more once stopped", async () => {
    const battery = library(Err(MISSING));
    const stop = followBattery(
      new FakeDomicileHost().domicile,
      () => undefined,
      { fail: () => undefined, timing: SOON, watch: battery.watch },
    );
    await settle();

    stop();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(battery.counts.started).toBe(1);
  });
});
