import { describe, expect, it } from "bun:test";
import { hexToHsv, hsvToHex, parseHex } from "./hsv";

describe(parseHex, () => {
  it("reads six hex digits, with or without a #", () => {
    expect(parseHex("1971C2")).toBe("#1971c2");
    expect(parseHex(" #1971c2 ")).toBe("#1971c2");
    expect(parseHex("blue")).toBeUndefined();
  });
});

describe(hsvToHex, () => {
  it("turns back what hexToHsv made", () => {
    for (const hex of ["#1971c2", "#000000", "#ffffff", "#ff0000", "#40c057"]) {
      expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    }
    expect(hexToHsv("#ff0000")).toEqual({ hue: 0, saturation: 1, value: 1 });
  });
});
