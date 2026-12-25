import { describe, expect, it } from "bun:test";
import type { OpenWindow } from "@domicile-desktop/showcase-kit/open-window";

import { panesOf, Split } from "./layout";
import {
  movedTo,
  NO_SESSIONS,
  sessionOf,
  shownOn,
  splitNext,
  switchedTo,
  TOP,
  withTop,
  withWindows,
} from "./sessions";

const AREA = { height: 40, width: 160, x: 0, y: 0 };

const windows = (...ids: string[]) =>
  ids.map((id) => ({ dialog: false, id, opener: undefined })) as readonly Pick<
    OpenWindow,
    "dialog" | "id" | "opener"
  >[];

const place = { area: AREA, beside: undefined, screen: "A" };

describe("withWindows", () => {
  it("opens a window in the session on the screen the user is on", () => {
    const one = withWindows(NO_SESSIONS, windows("a"), place);
    const two = withWindows(switchedTo(one, "A", 2), windows("a", "b"), place);
    expect(sessionOf(two, "a")).toBe(1);
    expect(sessionOf(two, "b")).toBe(2);
  });

  it("splits the way the user asked, once", () => {
    const asked = splitNext(
      withWindows(NO_SESSIONS, windows("a"), place),
      Split.Below,
    );
    const next = withWindows(asked, windows("a", "b"), {
      ...place,
      beside: "a",
    });
    expect(next.trees.get(1)).toMatchObject({ split: Split.Below });
    expect(next.split).toBeUndefined();
  });

  it("floats a dialog over the session of the window it is for", () => {
    const one = switchedTo(
      withWindows(NO_SESSIONS, windows("a"), place),
      "A",
      2,
    );
    const next = withWindows(
      one,
      [...windows("a"), { dialog: true, id: "b", opener: "a" }],
      place,
    );
    expect(sessionOf(next, "b")).toBe(1);
    expect(panesOf(next.trees.get(1))).toEqual(["a"]);
  });

  it("forgets a closed window, and is the same for no change", () => {
    const one = withWindows(NO_SESSIONS, windows("a", "b"), place);
    expect(withWindows(one, windows("a", "b"), place)).toBe(one);
    expect(panesOf(withWindows(one, windows("b"), place).trees.get(1))).toEqual(
      ["b"],
    );
  });
});

describe("switchedTo", () => {
  it("trades sessions with the screen that shows the one asked for", () => {
    const two = switchedTo(NO_SESSIONS, "B", 2);
    const next = switchedTo(two, "A", 2);
    expect(shownOn(next, "A", ["A", "B"])).toBe(2);
    expect(shownOn(next, "B", ["A", "B"])).toBe(1);
  });
});

describe("shownOn", () => {
  it("gives each screen a session of its own to begin with", () => {
    expect(shownOn(NO_SESSIONS, "A", ["A", "B"])).toBe(1);
    expect(shownOn(NO_SESSIONS, "B", ["A", "B"])).toBe(2);
  });
});

describe("movedTo", () => {
  it("takes a window to another session", () => {
    const one = withWindows(NO_SESSIONS, windows("a", "b"), place);
    const next = movedTo(one, "a", 3, AREA);
    expect(panesOf(next.trees.get(1))).toEqual(["b"]);
    expect(panesOf(next.trees.get(3))).toEqual(["a"]);
  });
});

describe("withTop", () => {
  it("opens the desk's own pane, and closes it", () => {
    const open = withTop(NO_SESSIONS, 1, undefined, AREA);
    expect(panesOf(open.trees.get(1))).toEqual([TOP]);
    expect(withWindows(open, [], place)).toBe(open);
    expect(panesOf(withTop(open, 1, undefined, AREA).trees.get(1))).toEqual([]);
  });
});
