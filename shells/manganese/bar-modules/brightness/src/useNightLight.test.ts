import { afterEach, describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { renderHook } from "@testing-library/react";

import type { NightLightOptions } from "./night-light-options";
import { useNightLight } from "./useNightLight";

const OFF: NightLightOptions = {
  from: "22:00",
  schedule: "off",
  to: "07:00",
  warmth: 50,
};

/** The color temperatures `fake` was asked for. */
const temperatures = (fake: FakeDesktop): number[] =>
  fake.calls.flatMap((call) =>
    call[0] === "displays.setColorTemperature" ? [call[1]] : [],
  );

describe("useNightLight", () => {
  afterEach(() => {
    globalThis.localStorage.clear();
  });

  it("sets the screen's color temperature", () => {
    const fake = new FakeDesktop();

    renderHook(() => useNightLight(fake.domicile, OFF, "UTC"));

    expect(temperatures(fake)).toEqual([6500]);
  });

  it("tints again when the options change", () => {
    const fake = new FakeDesktop();
    globalThis.localStorage.setItem("night-light:v1", '{"on":true}');
    const { rerender } = renderHook(
      ({ warmth }) => useNightLight(fake.domicile, { ...OFF, warmth }, "UTC"),
      { initialProps: { warmth: 50 } },
    );

    rerender({ warmth: 100 });

    expect(temperatures(fake)).toEqual([3000, 2000]);
  });
});
