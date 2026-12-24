// Lengths and sizes as the user reads them.

import type { Size } from "./driver";
import type { Settings, Units } from "./settings";

const MM_PER_INCH = 25.4;

/** How many of `units` a millimeter is. */
export const perMillimeter = (units: Units, dpi: number): number => {
  switch (units) {
    case "inches": {
      return 1 / MM_PER_INCH;
    }
    case "millimeters": {
      return 1;
    }
    case "pixels": {
      return dpi / MM_PER_INCH;
    }
  }
};

/** A box's size, such as `8.5 × 11.0 in`. */
export const sizeText = (
  { height, width }: Size,
  units: Units,
  dpi: number,
): string => {
  const scale = perMillimeter(units, dpi);
  const digits = units === "inches" ? 1 : 0;
  const [across, down] = [width, height].map((side) =>
    (side * scale).toFixed(digits),
  );
  return `${across} × ${down} ${UNIT[units]}`;
};

/** How much the scans of `boxes` take in memory, in bytes. */
export const scanBytes = (
  boxes: readonly Size[],
  { colors, deep, dpi }: Pick<Settings, "colors" | "deep" | "dpi">,
): number =>
  boxes.reduce((sum, { height, width }) => sum + height * width, 0) *
  (dpi / MM_PER_INCH) ** 2 *
  (colors === "color" ? 3 : 1) *
  (deep ? 2 : 1);

/** Bytes, such as `25 MB`. */
export const bytesText = (bytes: number): string => {
  const step = STEPS.findLast(({ size }) => bytes >= size);
  return step === undefined
    ? "under 1 KB"
    : `${(bytes / step.size).toFixed(bytes < step.size * 10 ? 1 : 0)} ${step.name}`;
};

const STEPS = [
  { name: "KB", size: 1e3 },
  { name: "MB", size: 1e6 },
  { name: "GB", size: 1e9 },
];

const UNIT: Record<Units, string> = {
  inches: "in",
  millimeters: "mm",
  pixels: "px",
};
