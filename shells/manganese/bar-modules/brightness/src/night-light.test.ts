import { describe, expect, it } from "bun:test";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";

import { colorTemperature, NEUTRAL } from "./color-temperature";
import type { NightLightSettings } from "./night-light";
import { nightLight } from "./night-light";
import type { Override } from "./night-light-override";
import { Schedule } from "./night-light-schedule";

const LATE: NightLightSettings = {
  schedule: Schedule.Hours({ from: 22 * 60, to: 7 * 60 }),
  warmth: 50,
};
const BY_HAND: NightLightSettings = { schedule: undefined, warmth: 50 };
const WARM = colorTemperature(50, 1);

const REFUSED: SystemError = {
  kind: SystemErrorKind.CompositorGone,
  message: "",
};

/**
 * A night light on a clock at `start`, whose `tick` moves the clock. Each
 * tint answers the next of `answers`, then succeeds.
 */
const desk = (
  start: string,
  override?: Override,
  answers: Result<"set", SystemError>[] = [],
) => {
  const clock = { now: new Date(start) };
  const tints: number[] = [];
  const failures: unknown[] = [];
  const kept: { override: Override | undefined } = { override };
  const ticks = new Set<() => void>();
  const light = nightLight({
    every: (_ms, tick) => {
      ticks.add(tick);
      return () => {
        ticks.delete(tick);
      };
    },
    log: (error) => {
      failures.push(error);
    },
    now: () => clock.now,
    store: (next) => {
      kept.override = next;
    },
    stored: () => kept.override,
    tint: (kelvin) => {
      tints.push(kelvin);
      return Promise.resolve(answers.shift() ?? Ok("set"));
    },
  });
  return {
    failures,
    kept,
    light,
    tick: (to: string) => {
      clock.now = new Date(to);
      for (const tick of ticks) {
        tick();
      }
    },
    ticks,
    tints,
  };
};

describe("nightLight", () => {
  it("tints the screen on its schedule", () => {
    const { light, tick, tints } = desk("2026-11-10T15:00");
    light.run(LATE);

    tick("2026-11-10T15:01");
    tick("2026-11-10T23:00");
    tick("2026-11-11T08:00");

    expect(tints).toEqual([NEUTRAL, WARM, NEUTRAL]);
  });

  it("reports whether it is on", () => {
    const { light, tick } = desk("2026-11-10T15:00");
    light.run(LATE);
    const heard: boolean[] = [];
    light.on.subscribe(() => {
      heard.push(light.on.current() ?? false);
    });

    tick("2026-11-10T23:00");

    expect(heard).toEqual([true]);
  });

  it("turns on by hand until the night's end", () => {
    const { kept, light, tick, tints } = desk("2026-11-10T15:00");
    light.run(LATE);

    light.toggle();
    tick("2026-11-11T06:59");
    tick("2026-11-11T07:00");

    expect(tints).toEqual([NEUTRAL, WARM, NEUTRAL]);
    expect(kept.override).toBeUndefined();
  });

  it("turns off by hand until the night's end", () => {
    const { light, tick, tints } = desk("2026-11-10T23:00");
    light.run(LATE);

    light.toggle();
    tick("2026-11-11T03:00");
    tick("2026-11-11T22:30");

    expect(tints).toEqual([WARM, NEUTRAL, WARM]);
  });

  it("turns back to the schedule by hand", () => {
    const { kept, light } = desk("2026-11-10T23:00");
    light.run(LATE);

    light.toggle();
    light.toggle();

    expect(kept.override).toBeUndefined();
    expect(light.on.current()).toBe(true);
  });

  it("stays on by hand for good without a schedule", () => {
    const { kept, light, tick, tints } = desk("2026-11-10T15:00");
    light.run(BY_HAND);

    light.toggle();
    tick("2026-12-25T15:00");

    expect(tints).toEqual([NEUTRAL, WARM]);
    expect(kept.override).toEqual({ on: true });
  });

  it("follows a schedule set after it was turned on by hand", () => {
    const { kept, light, tick, tints } = desk("2026-11-10T21:00");
    const stop = light.run(BY_HAND);
    light.toggle();

    stop();
    light.run(LATE);
    tick("2026-11-11T06:00");
    expect(light.on.current()).toBe(true);
    tick("2026-11-11T07:00");

    expect(tints.at(-1)).toBe(NEUTRAL);
    expect(kept.override).toBeUndefined();
  });

  it("keeps an override from before a reload", () => {
    const { light, tints } = desk("2026-11-10T15:00", { on: true });

    light.run(BY_HAND);

    expect(tints).toEqual([WARM]);
  });

  it("tints with new settings", () => {
    const { light, tints } = desk("2026-11-10T23:00");
    const stop = light.run(LATE);

    stop();
    light.run({ ...LATE, warmth: 100 });

    expect(tints).toEqual([WARM, colorTemperature(100, 1)]);
  });

  it("tints a new compositor's screen, which starts neutral", () => {
    const { light, tints } = desk("2026-11-10T23:00");
    light.run(LATE);

    light.tintAgain();

    expect(tints).toEqual([WARM, WARM]);
  });

  it("tints nothing again once stopped", () => {
    const { light, tints } = desk("2026-11-10T23:00");
    light.run(LATE)();

    light.tintAgain();

    expect(tints).toEqual([WARM]);
  });

  it("logs a failed tint and sends it again on the next tick, once", async () => {
    const { failures, light, tick, tints } = desk(
      "2026-11-10T23:00",
      undefined,
      [Err(REFUSED)],
    );
    light.run(LATE);
    await Promise.resolve();

    expect(failures).toEqual([REFUSED]);
    expect(tints).toEqual([WARM]);
    tick("2026-11-10T23:01");
    await Promise.resolve();
    tick("2026-11-10T23:02");

    expect(tints).toEqual([WARM, WARM]);
  });

  it("stops following its schedule when it stops", () => {
    const { light, ticks } = desk("2026-11-10T23:00");

    light.run(LATE)();

    expect(ticks.size).toBe(0);
  });
});
