// The benchmark night the site shows: crux's 5-run night of 2026-12-17
// (workflow run 49970144982, release benchmarks-77-1), copied from its
// summary.json. Its summary refused publication, so every page that shows it
// says it is preliminary. Swap in the final night here; the charts and claims
// read only this file.

import type { Measure } from "./compare";

/** Where a night's numbers come from, and whether they're final. */
export type Night = {
  readonly date: string;
  readonly preliminary: boolean;
  readonly release: string;
  readonly runs: number;
  readonly measures: {
    readonly browserLaunch: Measure;
    readonly editorLaunch: Measure;
    readonly slackLaunch: Measure;
    readonly inputLag: Measure;
    readonly restMemory: Measure;
    readonly busyMemory: Measure;
  };
  /**
   * Memory on the way from `restMemory` to `busyMemory`: with the browser's
   * pages open, then with Slack too. Every night since 2026-12-31 has both;
   * without them the site can't say how the saving grows.
   */
  readonly memoryOnTheWay?: {
    readonly browser: Measure;
    readonly browserAndSlack: Measure;
  };
};

export const NIGHT: Night = {
  date: "2026-12-17",
  measures: {
    browserLaunch: {
      label: "Open a browser with three pages",
      unit: "s",
      values: {
        domicile: { max: 1.6, median: 1.34, min: 1.25 },
        gnome: { max: 3.13, median: 2.75, min: 2.72 },
        hyprland: { max: 2.95, median: 2.8, min: 2.62 },
        plasma: { max: 2.99, median: 2.885, min: 2.78 },
        sway: { max: 3.15, median: 2.85, min: 2.46 },
      },
    },
    busyMemory: {
      label: "Memory with a browser, Slack and an editor open",
      unit: "MiB",
      values: {
        domicile: { max: 2122, median: 2100, min: 1903 },
        gnome: { max: 2337, median: 2257, min: 2048 },
        hyprland: { max: 2114, median: 2106, min: 1888 },
        plasma: { max: 2370, median: 2339, min: 2149 },
        sway: { max: 2115, median: 2027, min: 1815 },
      },
    },
    editorLaunch: {
      label: "Open an editor (VSCodium)",
      unit: "s",
      values: {
        domicile: { max: 2.82, median: 2.74, min: 2.66 },
        gnome: { max: 2.4, median: 2.36, min: 2.26 },
        hyprland: { max: 2.32, median: 2.3, min: 2.3 },
        plasma: { max: 2.57, median: 2.49, min: 2.4 },
        sway: { max: 2.47, median: 2.45, min: 2.34 },
      },
    },
    inputLag: {
      label: "Key press to screen, slowest 5%",
      unit: "ms",
      values: {
        domicile: { max: 6.5, median: 6.5, min: 5.9 },
        gnome: { max: 7.9, median: 7.3, min: 6.4 },
        hyprland: { max: 7.2, median: 7, min: 6.6 },
        plasma: { max: 8.2, median: 7.15, min: 6.9 },
        sway: { max: 7.5, median: 6.9, min: 6.6 },
      },
    },
    restMemory: {
      label: "Memory with nothing open",
      unit: "MiB",
      values: {
        domicile: { max: 757, median: 748, min: 740 },
        gnome: { max: 785, median: 782, min: 774 },
        hyprland: { max: 601, median: 598, min: 594 },
        plasma: { max: 886, median: 881, min: 875 },
        sway: { max: 487, median: 474, min: 469 },
      },
    },
    slackLaunch: {
      label: "Open Slack",
      unit: "s",
      values: {
        domicile: { max: 2.05, median: 2, min: 1.9 },
        gnome: { max: 2.17, median: 2.1, min: 2.04 },
        hyprland: { max: 2.02, median: 1.99, min: 1.96 },
        plasma: { max: 2.4, median: 2.365, min: 2.34 },
        sway: { max: 2.48, median: 2.43, min: 2.41 },
      },
    },
  },
  preliminary: true,
  release: "benchmarks-77-1",
  runs: 5,
};
