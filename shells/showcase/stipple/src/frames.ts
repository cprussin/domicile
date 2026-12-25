// Where each window's frame is.

import type { Box } from "@domicile-desktop/sdk/desktop/windows";
import type { Screen } from "@domicile-desktop/showcase-kit/floating";
import { cascaded } from "@domicile-desktop/showcase-kit/floating";
import type { OpenWindow } from "@domicile-desktop/showcase-kit/open-window";
import { openingSize } from "@domicile-desktop/showcase-kit/open-window";

/** The menu bar's height, and a title bar's with the frame's top edge. */
export const BAR = 32;

/** The frame's edge on each side. */
export const EDGE = 2;

/** The strip on the right the desktop's icons are in. */
const ICONS = 128;

export type Frame = {
  /** The whole frame, while nothing below is set. */
  box: Box;
  fullscreen: boolean;
  /** Rolled up to its title bar. */
  shaded: boolean;
  /** Fills the screen under the menu bar. */
  zoomed: boolean;
};

export type Frames = ReadonlyMap<string, Frame>;

/** `frames` with one for each of `windows`, a new one on `screen`. */
export const withFrames = (
  frames: Frames,
  windows: readonly OpenWindow[],
  screen: Screen,
): Frames =>
  windows.length === frames.size && windows.every(({ id }) => frames.has(id))
    ? frames
    : windows.reduce<Frames>(
        (all, window) =>
          new Map([
            ...all,
            [
              window.id,
              frames.get(window.id) ?? {
                box: openingBox(window, all, screen),
                fullscreen: false,
                shaded: false,
                zoomed: false,
              },
            ],
          ]),
        new Map(),
      );

const openingBox = (
  window: OpenWindow,
  frames: Frames,
  screen: Screen,
): Box => {
  const size = framedSize(window);
  const over =
    window.dialog && window.opener !== undefined
      ? frames.get(window.opener)?.box
      : undefined;
  return over === undefined
    ? cascaded(
        {
          height: screen.height - BAR,
          width: screen.width - ICONS,
          x: screen.x,
          y: screen.y + BAR,
        },
        size,
        [...frames.values()].map(({ box }) => box),
      )
    : {
        ...size,
        x: Math.round(over.x + (over.width - size.width) / 2),
        y: Math.max(BAR, Math.round(over.y + (over.height - size.height) / 2)),
      };
};

const SIZES = {
  app: { height: 420, width: 640 },
  page: { height: 640 - BAR - EDGE, width: 860 - 2 * EDGE },
};

/** `window`'s frame, around the size it opens at. */
const framedSize = (window: OpenWindow): Pick<Box, "height" | "width"> => {
  const { height, width } = openingSize(window, SIZES);
  return { height: height + BAR + EDGE, width: width + 2 * EDGE };
};

/** Where `frame` is drawn on `screen`. */
export const frameBox = (
  { box, fullscreen, shaded, zoomed }: Frame,
  { height, width, x, y }: Box,
): Box => {
  if (fullscreen) {
    return { height, width, x, y };
  } else {
    const open = zoomed ? { height: height - BAR, width, x, y: y + BAR } : box;
    return shaded ? { ...open, height: BAR } : open;
  }
};

/** `frames` with window `id`'s at `box`, no higher than the menu bar. */
export const moved = (frames: Frames, id: string, box: Box): Frames =>
  changed(frames, id, (frame) => ({
    ...frame,
    box: { ...box, y: Math.max(BAR, box.y) },
    zoomed: false,
  }));

/** `frames` with `state` of window `id` the other way, or as `now` says. */
export const toggled = (
  frames: Frames,
  id: string,
  state: "fullscreen" | "shaded" | "zoomed",
  now?: boolean,
): Frames =>
  changed(frames, id, (frame) => ({
    ...frame,
    [state]: now ?? !frame[state],
  }));

const changed = (
  frames: Frames,
  id: string,
  change: (frame: Frame) => Frame,
): Frames => {
  const frame = frames.get(id);
  return frame === undefined
    ? frames
    : new Map([...frames, [id, change(frame)]]);
};
