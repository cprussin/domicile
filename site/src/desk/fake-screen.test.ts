import { expect, test } from "bun:test";

import { fakeScreen, TOUR_ROOM } from "./fake-screen";

test("the screen ends above the tour, so no window is under it", () => {
  expect(fakeScreen().height).toBe(window.innerHeight - TOUR_ROOM);
  expect(fakeScreen().width).toBe(window.innerWidth);
});
