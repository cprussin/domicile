import { expect, test } from "bun:test";

import { DESKTOPS, desktopAt, isDesktop, pickedDesktop } from "./desktops";

test("knows its desktops, and nothing else", () => {
  expect(DESKTOPS.every(isDesktop)).toBe(true);
  expect(isDesktop("sway")).toBe(false);
  expect(isDesktop(null)).toBe(false);
});

test("runs the desktop asked for, else the one kept, else Manganese", () => {
  expect(pickedDesktop("atlas", "stipple")).toBe("atlas");
  expect(pickedDesktop("sway", "stipple")).toBe("stipple");
  expect(pickedDesktop(null, null)).toBe("manganese");
});

test("asks for a desktop by address", () => {
  expect(desktopAt("nightjar")).toBe("/?desktop=nightjar");
});
