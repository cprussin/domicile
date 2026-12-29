import { describe, expect, it } from "bun:test";
import { tabsBeside } from "./strip-tabs";
import type { StripPlace } from "./tree/frames";
import type { DrawnWindow } from "./useWindowMotion";
import { ShellWindow } from "./window";

const BOX = { height: 30, width: 600, x: 0, y: 0 };

/** Client `appId` drawn as tab `at` of the strip under node `up` above "a". */
const tab = (
  appId: string,
  at: number,
  up: number,
  motion: DrawnWindow["motion"] = "resting",
): Pick<DrawnWindow, "motion" | "placement" | "window"> => {
  const strip: StripPlace = {
    area: BOX,
    at,
    box: BOX,
    divided: false,
    end: BOX,
    endDivided: false,
    group: {
      moves: { id: "app:a", up },
      node: { id: "app:a", up },
      wells: 0,
      windows: [],
    },
    nested: false,
    open: false,
    tabs: 3,
  };
  const window = ShellWindow.App(appId, appId);
  return {
    motion,
    placement: {
      bar: BOX,
      bare: false,
      behind: undefined,
      depth: 0,
      frame: BOX,
      id: window.id,
      selected: false,
      soleTab: false,
      strip,
      surface: BOX,
      tabbed: undefined,
    },
    window,
  };
};

const beside = (
  drawn: Parameters<typeof tabsBeside>[0],
  appId: string,
): readonly string[] =>
  tabsBeside(drawn, `app:${appId}`).map(({ title }) => title);

describe("the tabs beside a tab", () => {
  it("are its strip's others, in the strip's order", () => {
    expect(
      beside([tab("c", 2, 1), tab("b", 1, 1), tab("a", 0, 1)], "b"),
    ).toEqual(["a", "c"]);
  });

  it("leave out another strip's tabs and those closing", () => {
    expect(
      beside([tab("a", 0, 1), tab("b", 0, 3), tab("c", 1, 1, "closing")], "a"),
    ).toEqual([]);
  });

  it("are none for a window that is gone", () => {
    expect(beside([tab("a", 0, 1)], "gone")).toEqual([]);
  });
});
