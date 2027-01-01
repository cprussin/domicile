// The benchmark night the preview shows: crux's 5-run night of 2026-12-31
// (workflow run 52904959522, release benchmarks-108-1). Preliminary. Hyprland
// has no numbers with Slack or the editor open: those runs were refused.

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
};

export const NIGHT: Night = {
  date: "2026-12-31",
  measures: {
    browserLaunch: {
      label: "Open a browser with three pages",
      unit: "s",
      values: {
        domicile: { max: 1.78, median: 1.27, min: 1.11 },
        gnome: { max: 3.33, median: 3.12, min: 3.02 },
        hyprland: { max: 3.16, median: 3.01, min: 2.97 },
        plasma: { max: 4.71, median: 3.61, min: 3.42 },
        sway: { max: 3.46, median: 3.4, min: 3.2 },
      },
    },
    busyMemory: {
      label: "Memory with a browser, Slack and an editor open",
      unit: "MiB",
      values: {
        domicile: { max: 1687, median: 1671, min: 1656 },
        gnome: { max: 2064, median: 2047, min: 2006 },
        hyprland: undefined,
        plasma: { max: 2191, median: 2173, min: 2169 },
        sway: { max: 1846, median: 1838, min: 1826 },
      },
    },
    editorLaunch: {
      label: "Open an editor (VSCodium)",
      unit: "s",
      values: {
        domicile: { max: 2.15, median: 2.05, min: 2.02 },
        gnome: { max: 2.34, median: 2.33, min: 2.26 },
        hyprland: undefined,
        plasma: { max: 2.52, median: 2.46, min: 2.45 },
        sway: { max: 2.48, median: 2.42, min: 2.39 },
      },
    },
    inputLag: {
      label: "Key press to screen, slowest 5%",
      unit: "ms",
      values: {
        domicile: { max: 6.6, median: 6.2, min: 5.9 },
        gnome: { max: 8, median: 7.4, min: 7.2 },
        hyprland: undefined,
        plasma: { max: 7.8, median: 7.4, min: 7.1 },
        sway: { max: 7.1, median: 7, min: 6.9 },
      },
    },
    restMemory: {
      label: "Memory with nothing open",
      unit: "MiB",
      values: {
        domicile: { max: 707, median: 703, min: 696 },
        gnome: { max: 782, median: 777, min: 773 },
        hyprland: { max: 727, median: 721, min: 720 },
        plasma: { max: 906, median: 899, min: 892 },
        sway: { max: 484, median: 482, min: 481 },
      },
    },
    slackLaunch: {
      label: "Open Slack",
      unit: "s",
      values: {
        domicile: { max: 1.86, median: 1.73, min: 1.71 },
        gnome: { max: 2.18, median: 2.16, min: 2.13 },
        hyprland: undefined,
        plasma: { max: 2.62, median: 2.42, min: 2.37 },
        sway: { max: 2.54, median: 2.52, min: 2.52 },
      },
    },
  },
  preliminary: true,
  release: "benchmarks-108-1",
  runs: 5,
};
