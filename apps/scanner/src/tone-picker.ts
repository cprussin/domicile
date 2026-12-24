// Sets the levels from a spot the user clicks: that spot becomes black, gray
// or white.

import type { Channel, Levels, Settings } from "./settings";

export type Tone = "black" | "gray" | "white";

/** One pixel's colors, from 0 to 1. */
export type Color = { red: number; green: number; blue: number };

const COLORS = ["red", "green", "blue"] as const;

/** Keeps black under white. */
const LEAST_APART = 8 / 255;

/**
 * `levels` with the spot of `color` made `tone`. On all colors, each moves by
 * its own amount, so a tint on the spot goes too.
 */
export const pickedLevels = (
  levels: Settings["levels"],
  channel: Channel,
  tone: Tone,
  color: Color,
): Settings["levels"] => {
  const picked = channel === "all" ? COLORS : [channel];
  const middle = (color.red + color.green + color.blue) / 3;
  return {
    ...levels,
    ...Object.fromEntries(
      picked.map((name) => [
        name,
        moved(
          levels[name],
          tone,
          color[name],
          channel === "all" ? middle : 0.5,
        ),
      ]),
    ),
  };
};

const moved = (
  levels: Levels,
  tone: Tone,
  value: number,
  middle: number,
): Levels => {
  switch (tone) {
    case "black": {
      return {
        ...levels,
        black: Math.min(value, levels.white - LEAST_APART),
      };
    }
    case "white": {
      return {
        ...levels,
        white: Math.max(value, levels.black + LEAST_APART),
      };
    }
    case "gray": {
      const within = (value - levels.black) / (levels.white - levels.black);
      return { ...levels, gamma: gammaFor(within, middle) };
    }
  }
};

/** The gamma that turns `from` into `to`, both between black and white. */
export const gammaFor = (from: number, to: number): number =>
  Math.min(5, Math.max(0.2, Math.log(inside(from)) / Math.log(inside(to))));

/** Where gamma `gamma` puts its middle handle, from black to white. */
export const middleFor = (gamma: number): number => 0.5 ** gamma;

const inside = (value: number): number => Math.min(0.97, Math.max(0.03, value));

/** The color at a spot of a picture, given in shares of its size. */
export const colorAt = async (
  bytes: Uint8Array,
  spot: { x: number; y: number },
): Promise<Color> => {
  const picture = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
  const canvas = new OffscreenCanvas(1, 1);
  const context = canvas.getContext("2d");
  if (context === null) {
    throw new Error("Can't read the picture's colors");
  } else {
    // Draws the picture so that the spot lands on the one pixel.
    context.drawImage(
      picture,
      -Math.min(picture.width - 1, Math.floor(spot.x * picture.width)),
      -Math.min(picture.height - 1, Math.floor(spot.y * picture.height)),
    );
    const [red = 0, green = 0, blue = 0] = context.getImageData(
      0,
      0,
      1,
      1,
    ).data;
    return { blue: blue / 255, green: green / 255, red: red / 255 };
  }
};
