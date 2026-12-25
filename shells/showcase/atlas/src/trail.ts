// The dotted trail from a window to the one it was opened from.

import type { Box } from "@domicile-desktop/sdk/desktop/windows";

import { centerOf } from "./sheet";

/** An SVG path between the nearest sides of two windows. */
export const trailBetween = (from: Box, to: Box): string => {
  const start = centerOf(from);
  const end = centerOf(to);
  const apart = {
    x: Math.max(to.x - from.x - from.width, from.x - to.x - to.width),
    y: Math.max(to.y - from.y - from.height, from.y - to.y - to.height),
  };
  if (apart.x >= apart.y) {
    const right = end.x > start.x;
    const x1 = right ? from.x + from.width : from.x;
    const x2 = right ? to.x : to.x + to.width;
    const middle = (x1 + x2) / 2;
    return `M${x1} ${start.y}C${middle} ${start.y} ${middle} ${end.y} ${x2} ${end.y}`;
  } else {
    const down = end.y > start.y;
    const y1 = down ? from.y + from.height : from.y;
    const y2 = down ? to.y : to.y + to.height;
    const middle = (y1 + y2) / 2;
    return `M${start.x} ${y1}C${start.x} ${middle} ${end.x} ${middle} ${end.x} ${y2}`;
  }
};
