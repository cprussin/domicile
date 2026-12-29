import { describe, expect, it } from "bun:test";

import { Asked, Motion } from "./vim-keys";
import type { Shown } from "./vim-motion";
import { goalOf } from "./vim-motion";

const NAMES = ["Pictures", "alps", "bay", "beach", "cave", "dune", "Bluff"];

/** Seven files, three across, with two rows in sight, from the third. */
const goal = (
  motion: Motion,
  { count, ...over }: Partial<Shown> & { count?: number } = {},
  letter?: string,
) =>
  goalOf(Asked.Move(motion, count, letter), {
    at: 2,
    columns: 3,
    found: [],
    letter: undefined,
    names: NAMES,
    onScreen: () => ({ first: 0, last: 5 }),
    ...over,
  });

describe(goalOf, () => {
  it("goes by rows and files, and stops at the ends", () => {
    expect(goal(Motion.Down)).toBe(5);
    expect(goal(Motion.Down, { count: 9 })).toBe(6);
    expect(goal(Motion.Up)).toBe(0);
    expect(goal(Motion.Left, { count: 2 })).toBe(0);
    expect(goal(Motion.Right)).toBe(3);
    expect(goal(Motion.RowStart, { at: 4 })).toBe(3);
    expect(goal(Motion.RowEnd, { at: 4 })).toBe(5);
    expect(goal(Motion.RowEnd, { at: 6 })).toBe(6);
  });

  it("starts at the first file when none is picked", () => {
    expect(goal(Motion.Down, { at: undefined })).toBe(0);
    expect(goal(Motion.Down, { at: undefined, count: 2 })).toBe(3);
    expect(goal(Motion.Down, { at: undefined, names: [] })).toBeUndefined();
  });

  it("goes to a file by its number", () => {
    expect(goal(Motion.First)).toBe(0);
    expect(goal(Motion.Last)).toBe(6);
    expect(goal(Motion.Last, { count: 4 })).toBe(3);
    expect(goal(Motion.First, { count: 99 })).toBe(6);
  });

  it("goes by what is in sight", () => {
    expect(goal(Motion.ScreenTop)).toBe(0);
    expect(goal(Motion.ScreenMiddle)).toBe(0);
    expect(goal(Motion.ScreenBottom)).toBe(3);
    expect(goal(Motion.HalfPageDown)).toBe(5);
    expect(goal(Motion.PageDown, { at: 0 })).toBe(6);
    expect(goal(Motion.PageUp, { at: 6 })).toBe(0);
  });

  it("goes round what was found", () => {
    const found = [1, 4];
    expect(goal(Motion.NextFound, { found })).toBe(4);
    expect(goal(Motion.NextFound, { count: 2, found })).toBe(1);
    expect(goal(Motion.PreviousFound, { found })).toBe(1);
    expect(goal(Motion.PreviousFound, { count: 2, found })).toBe(4);
    expect(goal(Motion.NextFound)).toBeUndefined();
  });

  it("goes to names that start with a letter, of either case", () => {
    expect(goal(Motion.NextLetter, {}, "b")).toBe(3);
    expect(goal(Motion.NextLetter, { count: 2 }, "b")).toBe(6);
    expect(goal(Motion.PreviousLetter, {}, "p")).toBe(0);
    expect(goal(Motion.NextLetter, {}, "z")).toBeUndefined();
    const letter = { back: false, letter: "b" };
    expect(goal(Motion.SameLetter, { letter })).toBe(3);
    expect(goal(Motion.SameLetterBack, { letter })).toBe(6);
    expect(goal(Motion.SameLetter)).toBeUndefined();
  });
});
