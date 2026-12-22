import { describe, expect, it } from "bun:test";

import { bytesText, scanBytes, sizeText } from "./measure";

const LETTER = { height: 279.4, width: 215.9 };

describe(sizeText, () => {
  it.each([
    ["inches", "8.5 × 11.0 in"],
    ["millimeters", "216 × 279 mm"],
    ["pixels", "2550 × 3300 px"],
  ] as const)("measures in %s", (units, text) => {
    expect(sizeText(LETTER, units, 300)).toBe(text);
  });
});

describe(scanBytes, () => {
  it("counts every color and bit scanned", () => {
    const gray = { colors: "gray" as const, deep: false, dpi: 300 };
    expect(scanBytes([LETTER], gray)).toBeCloseTo(2550 * 3300);
    expect(
      scanBytes([LETTER, LETTER], { ...gray, colors: "color", deep: true }),
    ).toBeCloseTo(2550 * 3300 * 12);
  });
});

describe(bytesText, () => {
  it.each([
    [500, "under 1 KB"],
    [2500, "2.5 KB"],
    [25_245_000, "25 MB"],
    [1_200_000_000, "1.2 GB"],
  ])("words %d", (bytes, text) => {
    expect(bytesText(bytes)).toBe(text);
  });
});
