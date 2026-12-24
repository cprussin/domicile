import { expect, test } from "bun:test";

import { browserClaim, memoryClaim } from "./claims";
import type { Measure } from "./compare";

const values = (domicile: number, others: number): Measure["values"] => {
  const at = (median: number) => ({
    max: median * 1.01,
    median,
    min: median * 0.99,
  });
  return {
    domicile: at(domicile),
    gnome: at(others * 1.1),
    hyprland: at(others),
    plasma: at(others * 1.2),
    sway: at(others * 1.05),
  };
};

const measure = (
  unit: Measure["unit"],
  domicile: number,
  others: number,
): Measure => ({ label: "", unit, values: values(domicile, others) });

test("claims how much faster a browser opens only when the night shows it clearly, and by at least 1.1×", () => {
  expect(browserClaim(measure("s", 1.3, 2.7))).toBe(
    "Your browser opens 2× faster than on Sway, Hyprland, GNOME or Plasma. No wonder: it was already running. It's the desktop.",
  );
  expect(browserClaim(measure("s", 2.6, 2.7))).toBeUndefined();
});

test("claims the memory saved, as a share of the best other desktop's, only when the night shows it clearly", () => {
  expect(memoryClaim(measure("MiB", 1500, 2000))).toBe(
    "25% less memory than the lightest of Sway, Hyprland, GNOME and Plasma, with the same apps open.",
  );
  expect(memoryClaim(measure("MiB", 1990, 2000))).toBeUndefined();
});
