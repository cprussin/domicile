import { describe, expect, it } from "bun:test";

import type { Monitor } from "./host";
import { calledBy, profileName } from "./monitor-names";

const monitor = (...names: string[]): Monitor => ({
  hdr: "off",
  mode: [1920, 1080],
  names,
});

const DELL = monitor(
  "drm-1",
  "DP-1",
  "DEL DELL U3219Q 2ZLS413",
  "Dell Inc. DELL U3219Q 2ZLS413",
);
const LAPTOP = monitor("drm-2", "eDP-1", "BOE NE135A1M-NY1");

describe("calledBy", () => {
  it("calls a panel by its model, whichever name the profile uses", () => {
    expect(calledBy("DP-1", [DELL])).toBe("DELL U3219Q");
    expect(calledBy("DEL DELL U3219Q 2ZLS413", [])).toBe("DELL U3219Q");
  });

  it("calls a laptop's own screen built in", () => {
    expect(calledBy("drm-2", [DELL, LAPTOP])).toBe("Built-in screen");
  });

  it("leaves a name that says no model", () => {
    expect(calledBy("drm-3", [DELL])).toBe("drm-3");
  });
});

describe("profileName", () => {
  it("prefers the panel, which any port keeps", () => {
    expect(profileName(DELL)).toBe("DEL DELL U3219Q 2ZLS413");
    expect(profileName(LAPTOP)).toBe("drm-2");
  });
});
