// Where each window is on the map.

import type { Box } from "@domicile-desktop/sdk/desktop/windows";
import type { OpenWindow } from "@domicile-desktop/showcase-kit/open-window";
import { openingSize } from "@domicile-desktop/showcase-kit/open-window";

import { roomFor } from "./placing";
import type { Point } from "./sheet";
import { centerOf } from "./sheet";

export type Spots = ReadonlyMap<string, Box>;

const SIZES = {
  app: { height: 420, width: 640 },
  page: { height: 640, width: 860 },
};

/**
 * `spots` with one for each of `windows`: a new one near `around`, a dialog
 * over its window, none over what is `written`. Those of closed windows stay, as after a reload the running
 * ones are listed one at a time.
 */
export const withWindows = (
  spots: Spots,
  windows: readonly OpenWindow[],
  around: Point,
  most: Pick<Box, "height" | "width">,
  written: readonly Box[],
): Spots =>
  windows.every(({ id }) => spots.has(id))
    ? spots
    : windows.reduce<Spots>((all, window) => {
        const size = fitted(openingSize(window, SIZES), most);
        const over =
          window.dialog && window.opener !== undefined
            ? all.get(window.opener)
            : undefined;
        const taken = [
          ...written,
          ...windows.flatMap(({ id }) => all.get(id) ?? []),
        ];
        return all.has(window.id)
          ? all
          : new Map([
              ...all,
              [
                window.id,
                over === undefined
                  ? roomFor(size, around, taken)
                  : middled(size, centerOf(over)),
              ],
            ]);
      }, spots);

const fitted = (
  { height, width }: Pick<Box, "height" | "width">,
  most: Pick<Box, "height" | "width">,
) => ({
  height: Math.round(Math.min(height, most.height)),
  width: Math.round(Math.min(width, most.width)),
});

const middled = (
  size: Pick<Box, "height" | "width">,
  { x, y }: Point,
): Box => ({
  ...size,
  x: Math.round(x - size.width / 2),
  y: Math.round(y - size.height / 2),
});

/** The part of `box` that `view` has, from 0 to 1. */
export const shareIn = (view: Box, box: Box): number => {
  const width =
    Math.min(view.x + view.width, box.x + box.width) - Math.max(view.x, box.x);
  const height =
    Math.min(view.y + view.height, box.y + box.height) -
    Math.max(view.y, box.y);
  return width <= 0 || height <= 0
    ? 0
    : (width * height) / (box.width * box.height);
};
