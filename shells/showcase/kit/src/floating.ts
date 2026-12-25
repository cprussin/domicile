// Boxes of windows the user moves and resizes.

import type { Display } from "@domicile-desktop/sdk/desktop/displays";
import type { Box, ClientWindow } from "@domicile-desktop/sdk/desktop/windows";
import { ResizeEdge } from "@domicile-desktop/sdk/window-state";

export type Limits = Pick<
  ClientWindow,
  "maxHeight" | "maxWidth" | "minHeight" | "minWidth"
>;

export const NO_LIMITS: Limits = {
  maxHeight: undefined,
  maxWidth: undefined,
  minHeight: undefined,
  minWidth: undefined,
};

/** Below this there is no window left to grab. */
const SMALLEST = 120;

/** `box` with `edge` pulled by a drag, within the client's `limits`. */
export const resized = (
  box: Box,
  edge: ResizeEdge,
  dx: number,
  dy: number,
  limits: Limits,
): Box => {
  const { bottom, left, right, top } = pulls(edge);
  const width = within(
    box.width + (right ? dx : 0) - (left ? dx : 0),
    limits.minWidth,
    limits.maxWidth,
  );
  const height = within(
    box.height + (bottom ? dy : 0) - (top ? dy : 0),
    limits.minHeight,
    limits.maxHeight,
  );
  return {
    height,
    width,
    x: left ? box.x + box.width - width : box.x,
    y: top ? box.y + box.height - height : box.y,
  };
};

const pulls = (edge: ResizeEdge) => ({
  bottom: [
    ResizeEdge.Bottom,
    ResizeEdge.BottomLeft,
    ResizeEdge.BottomRight,
  ].includes(edge),
  left: [ResizeEdge.Left, ResizeEdge.TopLeft, ResizeEdge.BottomLeft].includes(
    edge,
  ),
  right: [
    ResizeEdge.Right,
    ResizeEdge.TopRight,
    ResizeEdge.BottomRight,
  ].includes(edge),
  top: [ResizeEdge.Top, ResizeEdge.TopLeft, ResizeEdge.TopRight].includes(edge),
});

const within = (
  size: number,
  least: number | undefined,
  most: number | undefined,
): number => Math.max(least ?? SMALLEST, Math.min(size, most ?? size));

/** How far each new window steps from the last. */
const STEP = 32;

/** A box of `size` in `area`, clear of the corners of `taken`. */
export const cascaded = (
  area: Box,
  size: Pick<Box, "height" | "width">,
  taken: readonly Box[],
): Box => {
  const width = Math.min(size.width, area.width);
  const height = Math.min(size.height, area.height);
  const right = area.width - width;
  const down = area.height - height;
  // Around again from the corner once it runs out of room.
  const steps = Math.max(1, Math.floor(Math.min(right, down) / STEP));
  const places = Array.from({ length: steps }, (_, step) => ({
    x: Math.round(area.x + STEP * step + Math.min(STEP, right)),
    y: Math.round(area.y + STEP * step + Math.min(STEP, down)),
  })).filter(
    ({ x, y }) =>
      x + width <= area.x + area.width && y + height <= area.y + area.height,
  );
  const [corner = { x: area.x, y: area.y }] = [
    ...places.filter(({ x, y }) =>
      taken.every((box) => box.x !== x || box.y !== y),
    ),
    ...places,
  ];
  return { height, width, ...corner };
};

/** A screen, in the page's CSS pixels. */
export type Screen = Box & Pick<Display, "name">;

/** The screen the middle of `box` is on, or else the first. */
export const screenOf = (
  box: Box | undefined,
  screens: readonly Screen[],
): Screen | undefined => {
  const on =
    box === undefined
      ? undefined
      : screens.find(
          ({ height, width, x, y }) =>
            box.x + box.width / 2 >= x &&
            box.x + box.width / 2 < x + width &&
            box.y + box.height / 2 >= y &&
            box.y + box.height / 2 < y + height,
        );
  return on ?? screens[0];
};
