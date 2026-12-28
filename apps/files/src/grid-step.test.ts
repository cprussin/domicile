import { describe, expect, it } from "bun:test";

import { columnsOf, stepIn } from "./grid-step";

describe(columnsOf, () => {
  it("counts the tiles beside the first", () => {
    expect(columnsOf([0, 0, 0, 80, 80])).toBe(3);
    expect(columnsOf([0])).toBe(1);
    expect(columnsOf([])).toBe(1);
  });
});

describe(stepIn, () => {
  it("moves by one across, and by a row up and down", () => {
    expect(stepIn("ArrowRight", 3)).toBe(1);
    expect(stepIn("ArrowLeft", 3)).toBe(-1);
    expect(stepIn("ArrowDown", 3)).toBe(3);
    expect(stepIn("ArrowUp", 3)).toBe(-3);
    expect(stepIn("a", 3)).toBeUndefined();
  });

  it("has nowhere across in a list", () => {
    expect(stepIn("ArrowRight", 1)).toBeUndefined();
    expect(stepIn("ArrowLeft", 1)).toBeUndefined();
  });
});
