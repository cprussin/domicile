// The brightness automatic brightness asks for in a room's light, and how a
// level the user chose moves it.

/** The level in the dark, with nothing learned. */
const IN_THE_DARK = 0.1;

/** How much each tenfold of light adds. 10,000 lux, daylight, is full. */
const PER_DECADE = 0.225;

/** The dimmest level asked for; zero turns most panels off. */
const DIMMEST = 0.01;

/**
 * The level, 0 to 1, for `lux` of light, moved by `offset`: dim in the dark,
 * about half at 100 lux, full in daylight.
 */
export const brightnessFor = (lux: number, offset: number): number =>
  Math.min(1, Math.max(DIMMEST, curve(lux) + offset));

/** The largest offset, either way: from off to full. */
const LARGEST_OFFSET = 1;

/**
 * The offset once the user chose `level` at `lux`, having had `offset`.
 *
 * Unchanged at an end of the range the curve is already at or past: pressing
 * brighter on a full screen in the sun says nothing about other rooms.
 */
export const offsetFor = (
  lux: number,
  level: number,
  offset: number,
): number =>
  brightnessFor(lux, offset) === Math.max(DIMMEST, level)
    ? offset
    : Math.min(LARGEST_OFFSET, Math.max(-LARGEST_OFFSET, level - curve(lux)));

const curve = (lux: number): number =>
  IN_THE_DARK + PER_DECADE * Math.log10(1 + Math.max(0, lux));
