import { expect, test } from "bun:test";

import { browserClaim, memoryClaim, memoryTrend } from "./claims";
import type { Measure } from "./compare";
import type { Night } from "./night";
import { NIGHT } from "./night";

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

/** A night whose memory goes from rest to every app open, in MiB. */
const memoryNight = (
  rest: [domicile: number, others: number],
  browser: [domicile: number, others: number],
  browserAndSlack: [domicile: number, others: number],
  busy: [domicile: number, others: number],
): Night => ({
  ...NIGHT,
  measures: {
    ...NIGHT.measures,
    busyMemory: measure("MiB", ...busy),
    restMemory: measure("MiB", ...rest),
  },
  memoryOnTheWay: {
    browser: measure("MiB", ...browser),
    browserAndSlack: measure("MiB", ...browserAndSlack),
  },
});

test("says the memory saved grows with each app, from even with the browser open", () => {
  const trend = memoryTrend(
    memoryNight([700, 480], [870, 862], [1258, 1330], [1670, 1840]),
  );
  expect(trend?.rival).toBe("Hyprland");
  expect(trend?.steps.map(({ label, percent }) => [label, percent])).toEqual([
    ["Nothing open", 46],
    ["Browser", 1],
    ["Browser and Slack", -5],
    ["Browser, Slack and VSCodium", -9],
  ]);
  expect(trend?.summary).toBe(
    "With nothing open, Hyprland is lighter. Open a browser and it's about even. Every Electron app after that puts Domicile further ahead.",
  );
});

test("says nothing of it when the night doesn't show each step, or didn't measure them", () => {
  // More than 2% behind with the browser open.
  expect(
    memoryTrend(
      memoryNight([700, 480], [885, 862], [1258, 1330], [1670, 1840]),
    ),
  ).toBeUndefined();
  // No clear win with Slack.
  expect(
    memoryTrend(
      memoryNight([700, 480], [870, 862], [1325, 1330], [1670, 1840]),
    ),
  ).toBeUndefined();
  // No more saved with the editor.
  expect(
    memoryTrend(
      memoryNight([700, 480], [870, 862], [1258, 1330], [1740, 1840]),
    ),
  ).toBeUndefined();
  const { memoryOnTheWay: _, ...without } = memoryNight(
    [700, 480],
    [870, 862],
    [1258, 1330],
    [1670, 1840],
  );
  expect(memoryTrend(without)).toBeUndefined();
});
