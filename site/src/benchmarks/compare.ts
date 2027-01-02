// When a measure says Domicile is better: disjoint ranges and a median gap
// wider than either range, as the benchmark summary calls a difference (it
// also checks run counts and a 1% floor), so the site claims only what the
// numbers hold.

/** A measure's median run, then its lowest and highest. */
export type Range = {
  readonly median: number;
  readonly min: number;
  readonly max: number;
};

/** The desktops a benchmark night compares. */
export type Desktop = "domicile" | "gnome" | "hyprland" | "plasma" | "sway";

/** One measure of a night, lower being better, on each desktop that has one. */
export type Measure = {
  readonly label: string;
  readonly unit: "MiB" | "ms" | "s";
  readonly values: Readonly<
    { domicile: Range } & Record<
      Exclude<Desktop, "domicile">,
      Range | undefined
    >
  >;
};

/**
 * How many times better Domicile's median is than the best other desktop's,
 * when Domicile beats every other desktop clearly: the ranges don't touch,
 * and the medians are further apart than the wider range is wide.
 */
export const clearWin = (measure: Measure): number | undefined => {
  const { domicile, ...others } = measure.values;
  const rivals = Object.values(others).filter((range) => range !== undefined);
  const beatsEvery = rivals.every(
    (other) =>
      domicile.max < other.min &&
      other.median - domicile.median > Math.max(width(domicile), width(other)),
  );
  return beatsEvery
    ? Math.min(...rivals.map(({ median }) => median)) / domicile.median
    : undefined;
};

/** The other desktop with the lowest median. */
export const lightestOther = ({
  values,
}: Measure): Exclude<Desktop, "domicile"> => {
  const medians = (["gnome", "hyprland", "plasma", "sway"] as const).map(
    (id) => ({ id, median: values[id]?.median ?? Number.POSITIVE_INFINITY }),
  );
  return medians.reduce((best, next) =>
    next.median < best.median ? next : best,
  ).id;
};

/** How far apart two medians can be and still count as about even. */
const ABOUT_EVEN = 0.02;

/** Whether Domicile and `other` are about even: runs that overlap, or medians within 2%. */
export const breaksEven = (
  { values: { domicile, ...others } }: Measure,
  other: Exclude<Desktop, "domicile">,
): boolean => {
  const range = others[other];
  return (
    range !== undefined &&
    ((domicile.min <= range.max && range.min <= domicile.max) ||
      Math.abs(domicile.median / range.median - 1) <= ABOUT_EVEN)
  );
};

/** `factor` as a claim, rounded down to a tenth: "2×", "1.7×". */
export const timesBetter = (factor: number): string =>
  `${(Math.floor(factor * 10) / 10).toString()}×`;

const width = ({ max, min }: Range): number => max - min;
