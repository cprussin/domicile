// Colors as `"#rrggbb"`, and as the hue, saturation and value a picker moves.

/** `"#1971c2"`, lowercased, or `undefined` for anything else. */
export const parseHex = (value: string): string | undefined => {
  const trimmed = value.trim();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  return HEX.test(withHash) ? withHash.toLowerCase() : undefined;
};

export type Hsv = { hue: number; saturation: number; value: number };

/** The hue sextant, 0–6, of a color whose largest channel is `max`. */
const hueOf = (
  r: number,
  g: number,
  b: number,
  max: number,
  range: number,
): number => {
  if (range === 0) {
    return 0;
  } else if (max === r) {
    return ((g - b) / range + 6) % 6;
  } else if (max === g) {
    return (b - r) / range + 2;
  } else {
    return (r - g) / range + 4;
  }
};

/** A `"#rrggbb"` color as hue 0–360 and saturation and value 0–1. */
export const hexToHsv = (hex: string): Hsv => {
  const [r, g, b] = [1, 3, 5].map(
    (start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255,
  ) as [number, number, number];
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  const hue = hueOf(r, g, b, max, range);
  return {
    hue: hue * 60,
    saturation: max === 0 ? 0 : range / max,
    value: max,
  };
};

export const hsvToHex = ({ hue, saturation, value }: Hsv): string => {
  const channel = (n: number) => {
    const k = (n + hue / 60) % 6;
    const level =
      value - value * saturation * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(level * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
};

const HEX = /^#([0-9a-f]{6})$/i;
