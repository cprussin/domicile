import { describe, expect, it } from "bun:test";

import { trailBetween } from "./trail";

const BOX = { height: 100, width: 200, x: 0, y: 0 };

describe("trailBetween", () => {
  it("leaves the side that faces the other window", () => {
    expect(trailBetween(BOX, { ...BOX, x: 300 })).toStartWith("M200 50C");
    expect(trailBetween(BOX, { ...BOX, x: 300 })).toEndWith(" 300 50");
    expect(trailBetween({ ...BOX, x: 300 }, BOX)).toStartWith("M300 50C");
  });

  it("goes down to a window below", () => {
    expect(trailBetween(BOX, { ...BOX, x: 50, y: 300 })).toEndWith(" 150 300");
  });
});
