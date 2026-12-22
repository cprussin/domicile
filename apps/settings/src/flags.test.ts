import { describe, expect, it } from "bun:test";

import { isFound, needsRestart, optionNames, whyUnavailable } from "./flags";
import type { EngineFlag } from "./host";

const FLAG: EngineFlag = {
  chosen: 0,
  description: "Scrollbars that take no room.",
  id: "overlay-scrollbars",
  name: "Overlay Scrollbars",
  on: true,
  options: ["Default", "Enabled", "Disabled"],
  running: 0,
  running_text: undefined,
  text: undefined,
  unavailable: undefined,
};

describe(isFound, () => {
  it("finds a flag by every word, in any order and case", () => {
    expect(isFound(FLAG, " ROOM overlay ")).toBeTrue();
    expect(isFound(FLAG, "room underlay")).toBeFalse();
    expect(isFound(FLAG, "")).toBeTrue();
  });

  it("finds a flag by the start of its id after a #", () => {
    expect(isFound(FLAG, "#overlay-scroll")).toBeTrue();
    expect(isFound(FLAG, "#scrollbars")).toBeFalse();
  });
});

describe(needsRestart, () => {
  it("is so while the engine runs another option or text", () => {
    expect(needsRestart(FLAG)).toBeFalse();
    expect(needsRestart({ ...FLAG, chosen: 1 })).toBeTrue();
    const running = { ...FLAG, chosen: 1, running: 1, running_text: "a" };
    expect(needsRestart({ ...running, text: "a" })).toBeFalse();
    expect(needsRestart({ ...running, text: "b" })).toBeTrue();
  });

  it("isn't so for the text of a flag at its default, which nothing reads", () => {
    expect(needsRestart({ ...FLAG, running_text: "a", text: "b" })).toBeFalse();
  });
});

describe(optionNames, () => {
  it("says what the default is while the engine runs with it", () => {
    expect(optionNames(FLAG)[0]).toBe("Default (on)");
    expect(optionNames({ ...FLAG, on: false })[0]).toBe("Default (off)");
    expect(optionNames({ ...FLAG, running: 2 })[0]).toBe("Default");
    expect(optionNames({ ...FLAG, on: undefined })[0]).toBe("Default");
  });
});

describe(whyUnavailable, () => {
  it("says what set the flag when the desktop started", () => {
    expect(
      whyUnavailable({
        detail: "--disable-features=OverlayScrollbar",
        reason: "command_line",
      }),
    ).toBe(
      "Already set when the desktop started, by --disable-features=OverlayScrollbar.",
    );
  });
});
