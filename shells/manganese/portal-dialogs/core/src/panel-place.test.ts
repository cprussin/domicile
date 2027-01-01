import { describe, expect, it } from "bun:test";
import { panelFoot, panelShift, screenOf } from "./panel-place";

const SCREEN = { position: [1000, 0], size: [1000, 600] } as const;
const PANEL = [400, 100] as const;

describe(panelFoot, () => {
  it("is at the bottom middle of the screen", () => {
    expect(panelFoot(SCREEN)).toStrictEqual([1500, 576]);
  });
});

describe(panelShift, () => {
  it("goes as far as it is dragged", () => {
    expect(panelShift([-120, -200], PANEL, SCREEN)).toStrictEqual([-120, -200]);
  });

  it("stops at the left and the top of the screen", () => {
    expect(panelShift([-900, -900], PANEL, SCREEN)).toStrictEqual([-292, -468]);
  });

  it("stops at the right and the bottom of the screen", () => {
    expect(panelShift([900, 900], PANEL, SCREEN)).toStrictEqual([292, 16]);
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
