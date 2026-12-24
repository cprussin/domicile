import { describe, expect, test } from "bun:test";

import type { Measure } from "./compare";
import { clearWin, timesBetter } from "./compare";

const measure = (values: Measure["values"]): Measure => ({
  label: "Open a browser",
  unit: "s",
  values,
});

const range = (median: number, min: number, max: number) => ({
  max,
  median,
  min,
});

const others = {
  gnome: range(2.75, 2.72, 3.13),
  hyprland: range(2.8, 2.62, 2.95),
  plasma: range(2.885, 2.78, 2.99),
  sway: range(2.85, 2.46, 3.15),
};

describe("clearWin", () => {
  test("is how many times better Domicile is than the best other desktop, when it beats every one clearly", () => {
    expect(
      clearWin(measure({ domicile: range(1.34, 1.25, 1.6), ...others })),
    ).toBeCloseTo(2.75 / 1.34);
  });

  test("calls nothing when Domicile's range overlaps another desktop's", () => {
    expect(
      clearWin(measure({ domicile: range(2.2, 1.9, 2.5), ...others })),
    ).toBeUndefined();
  });

  test("calls nothing when the medians are closer than the wider range is wide", () => {
    expect(
      clearWin(
        measure({
          domicile: range(2.0, 1.0, 2.4),
          ...others,
          sway: range(2.6, 2.46, 2.7),
        }),
      ),
    ).toBeUndefined();
  });

  test("calls nothing when Domicile is clearly worse", () => {
    expect(
      clearWin(measure({ domicile: range(4, 3.9, 4.1), ...others })),
    ).toBeUndefined();
  });
});

describe("timesBetter", () => {
  test("rounds down to a tenth and drops a trailing .0", () => {
    expect(timesBetter(2.05)).toBe("2×");
    expect(timesBetter(1.79)).toBe("1.7×");
  });
});
