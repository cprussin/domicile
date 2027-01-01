import { describe, expect, it } from "bun:test";
import { barPlace, screenOf } from "./bar-place";

const SCREEN = { position: [0, 0], size: [1000, 600] } as const;
const BAR = [300, 40] as const;

describe(barPlace, () => {
  it("goes under the middle of the area", () => {
    expect(
      barPlace({ position: [300, 100], size: [400, 200] }, BAR, SCREEN),
    ).toStrictEqual([350, 308]);
  });

  it("goes above an area with no room under it", () => {
    expect(
      barPlace({ position: [300, 100], size: [400, 480] }, BAR, SCREEN),
    ).toStrictEqual([350, 52]);
  });

  it("goes inside the foot of an area with no room under or above it", () => {
    expect(
      barPlace({ position: [0, 0], size: [1000, 600] }, BAR, SCREEN),
    ).toStrictEqual([350, 552]);
  });

  it("stays on the screen beside a small area at its edge", () => {
    expect(
      barPlace({ position: [0, 0], size: [20, 20] }, BAR, SCREEN),
    ).toStrictEqual([8, 28]);
    expect(
      barPlace({ position: [980, 0], size: [20, 20] }, BAR, SCREEN),
    ).toStrictEqual([692, 28]);
  });

  it("stays on its own screen of several", () => {
    const right = { position: [1000, 200], size: [1000, 600] } as const;
    expect(
      barPlace({ position: [1000, 200], size: [20, 590] }, BAR, right),
    ).toStrictEqual([1008, 742]);
  });
});

describe(screenOf, () => {
  const left = { position: [0, 0], size: [1000, 600] } as const;
  const right = { position: [1000, 0], size: [1000, 600] } as const;

  it("is the one with most of the area", () => {
    expect(
      screenOf({ position: [900, 0], size: [300, 100] }, [left, right]),
    ).toBe(right);
    expect(
      screenOf({ position: [700, 0], size: [400, 100] }, [left, right]),
    ).toBe(left);
  });

  it("is none for an area on no screen", () => {
    expect(
      screenOf({ position: [3000, 0], size: [10, 10] }, [left, right]),
    ).toBeUndefined();
  });
});
