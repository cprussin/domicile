// The map's sheet: one big page, ruled into squares with names like C4.

import type { Box } from "@domicile-desktop/sdk/desktop/windows";

export type Point = { x: number; y: number };

export const SQUARE = { height: 1000, width: 1600 };

export const COLUMNS: readonly string[] = [..."ABCDEFGH"];
export const ROWS: readonly string[] = [..."123456"];

export const SHEET = {
  height: SQUARE.height * ROWS.length,
  width: SQUARE.width * COLUMNS.length,
};

/** The square `point` is in, or the nearest to it. */
export const squareAt = ({ x, y }: Point): string => {
  const column = nearest(COLUMNS, x / SQUARE.width);
  const row = nearest(ROWS, y / SQUARE.height);
  return `${column}${row}`;
};

const nearest = (names: readonly string[], at: number) =>
  names[Math.max(0, Math.min(names.length - 1, Math.floor(at)))];

/** Where the square `name` is, such as `c4`, or `undefined` for no square. */
export const squareNamed = (name: string): Box | undefined => {
  const [letter = "", ...digits] = name.trim().toUpperCase();
  const column = COLUMNS.indexOf(letter);
  const row = ROWS.indexOf(digits.join(""));
  return column === -1 || row === -1
    ? undefined
    : { ...SQUARE, x: column * SQUARE.width, y: row * SQUARE.height };
};

/** The names of the squares any of `box` is in. */
export const squaresOver = ({ height, width, x, y }: Box): readonly string[] =>
  COLUMNS.flatMap((letter, column) =>
    ROWS.filter(
      (_, row) =>
        column * SQUARE.width < x + width &&
        (column + 1) * SQUARE.width > x &&
        row * SQUARE.height < y + height &&
        (row + 1) * SQUARE.height > y,
    ).map((number) => `${letter}${number}`),
  );

export const centerOf = ({ height, width, x, y }: Box): Point => ({
  x: x + width / 2,
  y: y + height / 2,
});
