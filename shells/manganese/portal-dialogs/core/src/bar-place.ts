import type { Pair, Region } from "./region";
import { clamp, overlap } from "./region";

/** Between the bar and the area, and the least to the screen's edges. */
const GAP = 8;

/**
 * Where the bar of `area`'s buttons goes, sized `bar`: under the middle of the
 * area, above it when there is no room under it, or inside its foot when there
 * is none above it either. It stays on `screen`.
 */
export const barPlace = (area: Region, bar: Pair, screen: Region): Pair => {
  const [width, height] = bar;
  const top = screen.position[1] + GAP;
  const bottom = screen.position[1] + screen.size[1] - GAP - height;
  return [
    clamp(
      area.position[0] + (area.size[0] - width) / 2,
      screen.position[0] + GAP,
      screen.position[0] + screen.size[0] - GAP - width,
    ),
    lineOf(area, height, top, bottom),
  ];
};

/** The screen of `screens` with most of `area`, if any has some of it. */
export const screenOf = (
  area: Region,
  screens: readonly Region[],
): Region | undefined =>
  screens
    .map((screen) => ({ screen, shared: sizeOf(overlap(area, screen)) }))
    .filter(({ shared }) => shared > 0)
    .sort((a, b) => b.shared - a.shared)[0]?.screen;

/** The top of a bar `height` tall, kept between `top` and `bottom`. */
const lineOf = (
  { position, size }: Region,
  height: number,
  top: number,
  bottom: number,
): number => {
  const foot = position[1] + size[1];
  const above = position[1] - GAP - height;
  if (foot + GAP <= bottom) {
    return foot + GAP;
  } else if (above >= top) {
    return above;
  } else {
    return clamp(foot - GAP - height, top, bottom);
  }
};

const sizeOf = (region: Region | undefined): number =>
  region === undefined ? 0 : region.size[0] * region.size[1];
