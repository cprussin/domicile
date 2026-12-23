import { describe, expect, it } from "bun:test";

import type { Film } from "./films";
import { filmLevels, filmSettings, NO_FILM } from "./films";
import type { Histogram } from "./scanner-service";
import { DOCUMENT } from "./settings";

/** Tones from `from` to `to`, of 256, all as common. */
const tones = (from: number, to: number): number[] =>
  Array.from({ length: 256 }, (_, at) => (at >= from && at <= to ? 100 : 0));

const FRAME: Histogram = {
  blue: tones(51, 153),
  green: tones(26, 204),
  red: tones(10, 230),
};

const rounded = (levels: ReturnType<typeof filmLevels>) =>
  (["red", "green", "blue"] as const).map((channel) =>
    (["black", "white"] as const).map((end) =>
      Math.round(levels[channel][end] * 255),
    ),
  );

describe(filmLevels, () => {
  it("makes a negative's clear film black, whatever its tint", () => {
    const clear = { blue: 0.4, green: 0.2, red: 0.1 };
    const levels = filmLevels("negative", clear, FRAME);
    expect(rounded(levels)).toEqual([
      [26, 230],
      [51, 204],
      [102, 153],
    ]);
    expect(levels.all).toEqual(DOCUMENT.levels.all);
  });

  it("makes a slide's clear film white", () => {
    const clear = { blue: 0.8, green: 0.9, red: 0.95 };
    expect(rounded(filmLevels("slide", clear, FRAME))).toEqual([
      [10, 242],
      [26, 230],
      [51, 204],
    ]);
  });

  it("leaves out the few tones dust makes", () => {
    const red = tones(10, 230).with(255, 3);
    const levels = filmLevels(
      "gray_negative",
      { blue: 0, green: 0, red: 0 },
      { ...FRAME, red },
    );
    expect(Math.round(levels.red.white * 255)).toBe(230);
  });
});

describe(filmSettings, () => {
  it("fixes no frame alone, as any film does", () => {
    const film: Film = {
      id: "1",
      kind: "negative",
      levels: DOCUMENT.levels,
      name: "Gold 200",
    };
    expect(filmSettings(film)).toMatchObject({ fix: false, stock: "1" });
    expect(NO_FILM).toMatchObject({ fix: true, stock: undefined });
  });
});
