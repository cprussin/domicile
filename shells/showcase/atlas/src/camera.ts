// Where the user is looking: a point of the map in the middle of the view, and
// how large the map is drawn.

import type { Box } from "@domicile-desktop/sdk/desktop/windows";

import type { Point } from "./sheet";
import { centerOf, SHEET } from "./sheet";

export type Camera = Point & { zoom: number };

/** Windows are drawn pixel for pixel at 1. */
export const LARGEST = 2;

/** Below this, windows are for finding, not for using. */
export const READABLE = 0.5;

/** Kept clear around what the camera goes to. */
const MARGIN = 40;

/** A window's sign stands this far over it. */
export const SIGN = 44;

/** `camera`, no smaller than the whole map and no further than its edge. */
export const clamped = (camera: Camera, view: Box): Camera => ({
  x: Math.max(0, Math.min(SHEET.width, camera.x)),
  y: Math.max(0, Math.min(SHEET.height, camera.y)),
  zoom: Math.max(wholeOf(view).zoom, Math.min(LARGEST, camera.zoom)),
});

/** The whole map, in `view`. */
export const wholeOf = (view: Box): Camera => ({
  ...centerOf({ ...SHEET, x: 0, y: 0 }),
  zoom: Math.min(
    view.width / (SHEET.width + 8 * MARGIN),
    view.height / (SHEET.height + 8 * MARGIN),
  ),
});

/** How the map is laid on the page: its corner, in whole pixels. */
export const layOf = (camera: Camera, view: Box): Point & { zoom: number } => {
  const middle = centerOf(view);
  return {
    x: Math.round(middle.x - camera.x * camera.zoom),
    y: Math.round(middle.y - camera.y * camera.zoom),
    zoom: camera.zoom,
  };
};

/** The point of the map at `point` of the page. */
export const onMap = (camera: Camera, view: Box, point: Point): Point => {
  const middle = centerOf(view);
  return {
    x: camera.x + (point.x - middle.x) / camera.zoom,
    y: camera.y + (point.y - middle.y) / camera.zoom,
  };
};

/** What of the map `area` of the page shows. */
export const shownIn = (camera: Camera, view: Box, area: Box): Box => ({
  ...onMap(camera, view, area),
  height: area.height / camera.zoom,
  width: area.width / camera.zoom,
});

/** `camera` moved by `dx`, `dy` of the page. */
export const panned = (
  camera: Camera,
  view: Box,
  dx: number,
  dy: number,
): Camera =>
  clamped(
    {
      ...camera,
      x: camera.x + dx / camera.zoom,
      y: camera.y + dy / camera.zoom,
    },
    view,
  );

/** `camera` `by` times nearer, keeping what is at `point` of the page there. */
export const zoomed = (
  camera: Camera,
  view: Box,
  point: Point,
  by: number,
): Camera => {
  const { zoom } = clamped({ ...camera, zoom: camera.zoom * by }, view);
  const held = onMap(camera, view, point);
  const middle = centerOf(view);
  return clamped(
    {
      x: held.x - (point.x - middle.x) / zoom,
      y: held.y - (point.y - middle.y) / zoom,
      zoom,
    },
    view,
  );
};

/** The nearest look at `camera` that has all of the window at `box` in it. */
export const showing = (camera: Camera, view: Box, box: Box): Camera => {
  const zoom = camera.zoom < READABLE || camera.zoom > 1 ? 1 : camera.zoom;
  const reach = {
    height: view.height / zoom - 2 * MARGIN,
    width: view.width / zoom - 2 * MARGIN,
  };
  return clamped(
    {
      x: along(camera.x, reach.width, box.x, box.width),
      y: along(camera.y, reach.height, box.y - SIGN, box.height + SIGN),
      zoom,
    },
    view,
  );
};

/** The nearest middle to `at` with `start` to `start + size` in reach. */
const along = (at: number, reach: number, start: number, size: number) => {
  const least = start + size - reach / 2;
  const most = start + reach / 2;
  // What does not fit is shown from its start.
  return least > most ? most : Math.max(least, Math.min(most, at));
};

/** `box` from corner to corner of the page's `screen`. */
export const filling = (view: Box, screen: Box, box: Box): Camera => {
  const middle = centerOf(view);
  return {
    x: box.x + middle.x - screen.x,
    y: box.y + middle.y - screen.y,
    zoom: 1,
  };
};
