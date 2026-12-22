// Where a part of the page is on the desk, and how far a display that joined
// or left moved it.
//
// The page's pixels are the desk's, measured from the corner of the box around
// every display. A display added above or left of the others moves them all in
// it, though nothing moved on their glass. Anything that remembers a place on
// the desk carries it along with its screen, or it would see a move.

import { createContext } from "react";
import type { Rect } from "../rect";
import type { Point } from "../settle";

/** Each screen's box on the desk, by name. */
export type ScreenBoxes = Readonly<Record<string, Rect>>;

/** A place on the desk: the screen it is on, among the desk's as they were. */
export type DeskPlace = { on: string | undefined; screens: ScreenBoxes };

/**
 * Every screen's box. Its value must keep its identity until a box changes:
 * every part of every window reads it.
 */
export const ScreenBoxesContext = createContext<ScreenBoxes>({});

/** The screen the parts inside are drawn on, or `undefined` for none. */
export const OnScreen = createContext<string | undefined>(undefined);

/**
 * How far a spot on the desk at `was` moved by the time of `now` with its
 * screen, or with the one it is on at `now` if its own left.
 */
export const shiftBetween = (was: DeskPlace, now: DeskPlace): Point =>
  screenShift(was, now, was.on) ??
  screenShift(was, now, now.on) ?? { x: 0, y: 0 };

/** `spot`, moved by `shift`. */
export const shiftedBy = <T extends Point>(spot: T, shift: Point): T => ({
  ...spot,
  x: spot.x + shift.x,
  y: spot.y + shift.y,
});

/** How far screen `name` moved, or `undefined` if either desk lacks it. */
const screenShift = (
  was: DeskPlace,
  now: DeskPlace,
  name: string | undefined,
): Point | undefined => {
  const before = name === undefined ? undefined : was.screens[name];
  const after = name === undefined ? undefined : now.screens[name];
  return before === undefined || after === undefined
    ? undefined
    : { x: after.x - before.x, y: after.y - before.y };
};
