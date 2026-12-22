import { describe, expect, it } from "bun:test";

import type { Turned } from "./documents";
import { fakeService } from "./fake-scanner";
import { cutPage, HALVES } from "./page-cuts";

const page = (turned: Turned) => ({
  dpi: 300,
  height: 200,
  id: "old",
  path: "/pages/old.png",
  turned,
  width: 100,
});

/** The area asked for when the left half of a turned page is cut out. */
const leftHalf = async (turned: Turned) => {
  const service = fakeService();
  const [left] = HALVES;
  if (left === undefined) {
    throw new Error("A page has halves");
  } else {
    const cut = await cutPage(service, page(turned), left, {
      deep: false,
      newId: () => "new",
    });
    const [call] = (
      service.develop as ReturnType<typeof import("bun:test").mock>
    ).mock.calls;
    return { area: call?.[1].area, cut };
  }
};

describe("cutPage", () => {
  it("cuts what the user sees, however the page is turned", async () => {
    const areas = [];
    for (const turned of [0, 1, 2, 3] as const) {
      areas.push((await leftHalf(turned)).area);
    }
    expect(areas).toEqual([
      { angle: 0, height: 1, width: 0.5, x: 0, y: 0 },
      // Turned right, the page's bottom is on the left.
      { angle: 0, height: 0.5, width: 1, x: 0, y: 0.5 },
      { angle: 0, height: 1, width: 0.5, x: 0.5, y: 0 },
      { angle: 0, height: 0.5, width: 1, x: 0, y: 0 },
    ]);
  });

  it("keeps the page's turn and detail", async () => {
    expect((await leftHalf(3)).cut).toMatchObject({
      dpi: 300,
      id: "new",
      path: "/pages/1.png",
      turned: 3,
    });
  });
});
