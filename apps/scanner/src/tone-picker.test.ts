import { describe, expect, it } from "bun:test";

import { DOCUMENT, PLAIN_LEVELS } from "./settings";
import { gammaFor, middleFor, pickedLevels } from "./tone-picker";

const LEVELS = DOCUMENT.levels;
const TINTED = { blue: 0.5, green: 0.6, red: 0.7 };

describe(pickedLevels, () => {
  it("makes a spot white in every color, which takes its tint away", () => {
    const { all, blue, green, red } = pickedLevels(
      LEVELS,
      "all",
      "white",
      TINTED,
    );
    expect([red.white, green.white, blue.white]).toEqual([0.7, 0.6, 0.5]);
    expect(all).toEqual(PLAIN_LEVELS);
  });

  it("makes a spot gray, as bright as it was", () => {
    const { blue, red } = pickedLevels(LEVELS, "all", "gray", TINTED);
    expect(0.7 ** (1 / red.gamma)).toBeCloseTo(0.6);
    expect(0.5 ** (1 / blue.gamma)).toBeCloseTo(0.6);
  });

  it("moves only the color chosen", () => {
    const levels = pickedLevels(LEVELS, "red", "black", TINTED);
    expect(levels.red.black).toBeCloseTo(0.7);
    expect(levels.green).toEqual(PLAIN_LEVELS);
  });

  it("keeps black under white", () => {
    const { red } = pickedLevels(LEVELS, "red", "black", { ...TINTED, red: 1 });
    expect(red.black).toBeLessThan(red.white);
  });
});

describe(gammaFor, () => {
  it("undoes where a gamma puts its middle", () => {
    expect(gammaFor(middleFor(2), 0.5)).toBeCloseTo(2);
    expect(gammaFor(middleFor(0.5), 0.5)).toBeCloseTo(0.5);
  });
});
