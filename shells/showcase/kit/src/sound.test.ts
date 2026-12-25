import { expect, it } from "bun:test";

import { volumeAfter } from "./sound";

it("changes the volume by whole percents, from silent to full", () => {
  expect(volumeAfter(40, 5)).toBe(0.45);
  expect(volumeAfter(3, -5)).toBe(0);
  expect(volumeAfter(98, 5)).toBe(1);
});
