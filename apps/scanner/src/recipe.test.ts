import { describe, expect, it } from "bun:test";

import { recipeFor } from "./recipe";
import { DOCUMENT } from "./settings";

const AREA = { angle: 1, height: 1, width: 1, x: 0, y: 0 };

describe(recipeFor, () => {
  it("cuts the page out and fixes it as paper", () => {
    expect(recipeFor(DOCUMENT, 300, AREA)).toMatchObject({
      area: AREA,
      colors: "color",
      dpi: 300,
      fix: "paper",
      negative: false,
    });
  });

  it("leaves the tones alone when asked", () => {
    expect(recipeFor({ ...DOCUMENT, fix: false }, 300, AREA).fix).toBe("off");
  });

  it("turns a negative positive, and back when inverted", () => {
    const film = { ...DOCUMENT, source: "film" as const };
    expect(recipeFor(film, 300, AREA).negative).toBe(true);
    expect(recipeFor({ ...film, invert: true }, 300, AREA).negative).toBe(
      false,
    );
    expect(recipeFor({ ...film, film: "slide" }, 300, AREA).negative).toBe(
      false,
    );
  });

  it("makes a black & white negative gray", () => {
    const film = {
      ...DOCUMENT,
      film: "gray_negative" as const,
      source: "film" as const,
    };
    expect(recipeFor(film, 300, AREA)).toMatchObject({
      colors: "gray",
      negative: true,
    });
    expect(recipeFor({ ...film, source: "glass" }, 300, AREA).colors).toBe(
      "color",
    );
  });

  it("evens out grain on film only", () => {
    const grainy = { ...DOCUMENT, grain: 40 };
    expect(recipeFor(grainy, 300, AREA).grain).toBe(0);
    expect(recipeFor({ ...grainy, source: "film" }, 300, AREA).grain).toBe(40);
  });

  it("knows how fine each print's dots are", () => {
    expect(
      recipeFor({ ...DOCUMENT, dots: "magazine" }, 300, AREA).dots_per_inch,
    ).toBe(133);
  });
});
