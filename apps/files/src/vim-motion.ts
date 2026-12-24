// Where a motion goes among the files shown, by their places in order.

import { steppedTo } from "@domicile-desktop/sdk-component-library/list-walk";

import type { Move } from "./vim-keys";
import { Motion } from "./vim-keys";

/** The letter last gone to, and whether the way was back. */
export type Letter = { back: boolean; letter: string };

/** The files shown, as a motion sees them. */
export type Shown = {
  /** The one a motion starts from. */
  at: number | undefined;
  /** How many are beside each other. */
  columns: number;
  /** Those the last find found, in order. */
  found: readonly number[];
  letter: Letter | undefined;
  names: readonly string[];
  /** The first and last in sight. */
  onScreen: () => { first: number; last: number };
};

/** The file `move` goes to, if to any. */
export const goalOf = (
  { count, letter, motion }: Move,
  shown: Shown,
): number | undefined => {
  const { columns, found, names, onScreen } = shown;
  const times = count ?? 1;
  const at = shown.at ?? 0;
  const row = at - (at % columns);
  const last = names.length - 1;
  const step = (by: number) => steppedTo(at, by, names.length);
  /** `rows` down, of which the first is to the first file from nowhere. */
  const down = (rows: number) =>
    step((shown.at === undefined ? rows - 1 : rows) * columns);
  const rowsOnScreen = () => {
    const screen = onScreen();
    return Math.max(Math.ceil((screen.last - screen.first + 1) / columns), 1);
  };
  const byLetter = (wanted: Letter | undefined, turned: boolean) =>
    wanted === undefined
      ? undefined
      : round(
          startingWith(names, wanted.letter),
          at,
          wanted.back === turned ? times : -times,
        );
  if (names.length === 0) {
    return undefined;
  } else {
    switch (motion) {
      case Motion.Down: {
        return down(times);
      }
      case Motion.Up: {
        return step(-times * columns);
      }
      case Motion.Left: {
        return step(-times);
      }
      case Motion.Right: {
        return step(shown.at === undefined ? times - 1 : times);
      }
      case Motion.RowStart: {
        return row;
      }
      case Motion.RowEnd: {
        return Math.min(row + columns - 1, last);
      }
      case Motion.First: {
        return Math.min(times - 1, last);
      }
      case Motion.Last: {
        return count === undefined ? last : Math.min(count - 1, last);
      }
      case Motion.ScreenTop: {
        return onScreen().first;
      }
      case Motion.ScreenMiddle: {
        return (
          onScreen().first + Math.floor((rowsOnScreen() - 1) / 2) * columns
        );
      }
      case Motion.ScreenBottom: {
        return onScreen().first + (rowsOnScreen() - 1) * columns;
      }
      case Motion.HalfPageDown: {
        return step(times * halfOf(rowsOnScreen()) * columns);
      }
      case Motion.HalfPageUp: {
        return step(-times * halfOf(rowsOnScreen()) * columns);
      }
      case Motion.PageDown: {
        return step(times * rowsOnScreen() * columns);
      }
      case Motion.PageUp: {
        return step(-times * rowsOnScreen() * columns);
      }
      case Motion.NextFound: {
        return round(found, at, times);
      }
      case Motion.PreviousFound: {
        return round(found, at, -times);
      }
      case Motion.NextLetter:
      case Motion.PreviousLetter: {
        return byLetter(letterOf({ letter, motion }), false);
      }
      case Motion.SameLetter: {
        return byLetter(shown.letter, false);
      }
      case Motion.SameLetterBack: {
        return byLetter(shown.letter, true);
      }
    }
  }
};

/** The letter `move` goes to, for a later `;` or `,`. */
export const letterOf = ({
  letter,
  motion,
}: Pick<Move, "letter" | "motion">): Letter | undefined =>
  letter === undefined
    ? undefined
    : { back: motion === Motion.PreviousLetter, letter };

const halfOf = (rows: number): number => Math.max(Math.floor(rows / 2), 1);

const startingWith = (
  names: readonly string[],
  letter: string,
): readonly number[] =>
  names.flatMap((name, index) =>
    name.toLowerCase().startsWith(letter.toLowerCase()) ? [index] : [],
  );

/** The one of `places` that is `by` from `at`, going round past the ends. */
const round = (
  places: readonly number[],
  at: number,
  by: number,
): number | undefined => {
  if (places.length === 0) {
    return undefined;
  } else {
    const from =
      by > 0
        ? Math.max(
            places.findIndex((place) => place > at),
            0,
          )
        : places.findLastIndex((place) => place < at);
    const steps = by > 0 ? by - 1 : by + 1;
    const to = (from + steps) % places.length;
    return places[to < 0 ? to + places.length : to];
  }
};
