// The character grid everything is laid out on.

import type { Box } from "@domicile-desktop/sdk/desktop/windows";

/** One character, in CSS pixels. */
export const CELL = { height: 20, width: 9 };

/** `screen`'s room for panes in whole cells, above its status line. */
export const roomOn = ({
  height,
  width,
}: Pick<Box, "height" | "width">): Box => ({
  height: Math.floor(height / CELL.height) - 1,
  width: Math.floor(width / CELL.width),
  x: 0,
  y: 0,
});

/** `cells` on `screen` in CSS pixels, the grid in the middle of it. */
export const pixelsOf = (cells: Box, screen: Box): Box => ({
  height: cells.height * CELL.height,
  width: cells.width * CELL.width,
  x:
    screen.x +
    Math.floor((screen.width % CELL.width) / 2) +
    cells.x * CELL.width,
  y: screen.y + cells.y * CELL.height,
});

/** What a pane's border takes of it, in cells. */
export const BORDER = { height: 2, width: 2 };

/** A window's size, before it says one. */
export type Size = { height?: number | undefined; width?: number | undefined };

/** A pane for a window of `size` pixels, in the middle of `room`. */
export const floatingIn = (size: Size, room: Box): Box => {
  const cells = (pixels: number, cell: number, border: number, most: number) =>
    Math.min(Math.ceil(pixels / cell) + border, most);
  const width = cells(size.width ?? 480, CELL.width, BORDER.width, room.width);
  const height = cells(
    size.height ?? 300,
    CELL.height,
    BORDER.height,
    room.height,
  );
  return {
    height,
    width,
    x: Math.floor((room.width - width) / 2),
    y: Math.floor((room.height - height) / 2),
  };
};
