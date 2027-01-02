// The benchmark night the preview shows: crux's 5-run night of 2027-01-01
// (workflow run 53108941903, release benchmarks-110-1).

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
  date: "2027-01-01",
  measures: {
    browserLaunch: {
      label: "Open a browser with three pages",
      unit: "s",
      values: {
        domicile: { max: 1.37, median: 1.08, min: 1 },
        gnome: { max: 3.11, median: 3.01, min: 2.98 },
        hyprland: { max: 3.32, median: 3.15, min: 3.11 },
        plasma: { max: 3.65, median: 3.52, min: 3.41 },
        sway: { max: 3.42, median: 3.4, min: 3.32 },
      },
    },
    busyMemory: {
      label: "Memory with a browser, Slack and an editor open",
      unit: "MiB",
      values: {
        domicile: { max: 1688, median: 1674, min: 1668 },
        gnome: { max: 2055, median: 2049, min: 2038 },
        hyprland: { max: 1896, median: 1893, min: 1890 },
        plasma: { max: 2188, median: 2183, min: 2167 },
        sway: { max: 1834, median: 1831, min: 1817 },
      },
    },
    editorLaunch: {
      label: "Open an editor (VSCodium)",
      unit: "s",
      values: {
        domicile: { max: 2.09, median: 2.05, min: 2.01 },
        gnome: { max: 2.3, median: 2.28, min: 2.24 },
        hyprland: { max: 2.28, median: 2.25, min: 2.19 },
        plasma: { max: 2.43, median: 2.38, min: 2.36 },
        sway: { max: 2.41, median: 2.35, min: 2.32 },
      },
    },
    inputLag: {
      label: "Key press to page paint (p95)",
      unit: "ms",
      values: {
        domicile: { max: 7.2, median: 6.6, min: 6 },
        gnome: { max: 7.6, median: 7.4, min: 7.2 },
        hyprland: { max: 7.4, median: 7.3, min: 6.8 },
        plasma: { max: 7.5, median: 7.3, min: 7.1 },
        sway: { max: 7.5, median: 7, min: 7 },
      },
    },
    restMemory: {
      label: "Memory with nothing open",
      unit: "MiB",
      values: {
        domicile: { max: 705, median: 700, min: 695 },
        gnome: { max: 780, median: 773, min: 772 },
        hyprland: { max: 722, median: 720, min: 717 },
        plasma: { max: 902, median: 896, min: 884 },
        sway: { max: 484, median: 480, min: 470 },
      },
    },
    slackLaunch: {
      label: "Open Slack",
      unit: "s",
      values: {
        domicile: { max: 1.86, median: 1.72, min: 1.68 },
        gnome: { max: 2.14, median: 2.1, min: 2.07 },
        hyprland: { max: 2.19, median: 2.07, min: 1.96 },
        plasma: { max: 2.55, median: 2.42, min: 2.34 },
        sway: { max: 2.51, median: 2.49, min: 2.44 },
      },
    },
  },
  memoryOnTheWay: {
    browser: {
      label: "Memory with a browser open",
      unit: "MiB",
      values: {
        domicile: { max: 875, median: 871, min: 868 },
        gnome: { max: 1126, median: 1123, min: 1120 },
        hyprland: { max: 924, median: 923, min: 918 },
        plasma: { max: 1256, median: 1250, min: 1240 },
        sway: { max: 865, median: 859, min: 857 },
      },
    },
    browserAndSlack: {
      label: "Memory with a browser and Slack open",
      unit: "MiB",
      values: {
        domicile: { max: 1274, median: 1268, min: 1264 },
        gnome: { max: 1587, median: 1577, min: 1562 },
        hyprland: { max: 1391, median: 1389, min: 1375 },
        plasma: { max: 1701, median: 1692, min: 1668 },
        sway: { max: 1338, median: 1332, min: 1319 },
      },
    },
  },
  preliminary: true,
  release: "benchmarks-110-1",
  runs: 5,
};
