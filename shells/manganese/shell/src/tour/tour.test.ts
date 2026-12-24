import { describe, expect, it } from "bun:test";
import {
  DEFAULT_KEYBINDINGS,
  launcher,
  workspace,
} from "@domicile-desktop/manganese-window-management/keyboard/commands";

import type { Sight } from "./tour";
import { followed, lessonsFor, startedOn } from "./tour";

const LESSONS = lessonsFor({ keybindings: DEFAULT_KEYBINDINGS });

const EMPTY: Sight = {
  active: undefined,
  overviewOpen: false,
  pressed: 0,
  sideBySide: 0,
  windows: [],
  workspace: "1",
};

/** The titles the tour is on as the desk goes through `sights`. */
const titles = (sights: readonly Sight[], first = EMPTY) => {
  let tour = startedOn(first);
  return sights.map((sight) => {
    tour = followed(tour, LESSONS, sight);
    return LESSONS[tour.lesson]?.title;
  });
};

describe(lessonsFor, () => {
  it("shows the keys manganese binds", () => {
    expect(LESSONS.map(({ keys }) => keys)).toEqual([
      ["Super", "Space"],
      ["Super", "Space"],
      ["Super", "B"],
      ["Super", "Left arrow"],
      ["Super", "2"],
      ["Super"],
    ]);
  });

  it("shows a shell's own keys, and leaves out what it binds to none", () => {
    expect(
      lessonsFor({
        keybindings: { "Alt+p": launcher(), "Ctrl+Shift+2": workspace("2") },
      }).map(({ keys }) => keys),
    ).toEqual([
      ["Alt", "P"],
      ["Alt", "P"],
      ["Ctrl", "Shift", "2"],
    ]);
  });
});

describe(followed, () => {
  it("goes on as each thing it asks for happens", () => {
    const one = { ...EMPTY, active: "a", sideBySide: 1, windows: ["a"] };
    const two = { ...one, active: "b", windows: ["a", "b"] };
    const split = { ...two, pressed: 1, sideBySide: 2 };
    const left = { ...split, active: "a", pressed: 2 };
    const away = { ...left, active: undefined, sideBySide: 0, workspace: "2" };
    const overview = { ...away, overviewOpen: true };
    expect(
      titles([EMPTY, one, two, split, left, away, overview, away]),
    ).toEqual([
      "Open anything",
      "Now open a second one",
      "Put them side by side",
      "Hop between them",
      "Get a fresh desk",
      "See all of it",
      // Still explained while it is open.
      "See all of it",
      undefined,
    ]);
  });

  it("counts a new window, not one that was open or one that closed", () => {
    const open = { ...EMPTY, active: "setup", windows: ["setup"] };
    expect(titles([EMPTY, { ...EMPTY, windows: ["a"] }], open)).toEqual([
      "Open anything",
      "Now open a second one",
    ]);
  });

  it("skips putting windows side by side when they are", () => {
    const tiled = { ...EMPTY, sideBySide: 2, windows: ["a", "b"] };
    const more = { ...tiled, windows: ["a", "b", "c"] };
    const most = { ...more, windows: ["a", "b", "c", "d"] };
    expect(titles([more, most, most], tiled)).toEqual([
      "Now open a second one",
      "Hop between them",
      "Hop between them",
    ]);
  });

  it("takes no pointer wandering to another window for the keys", () => {
    const hop = { lesson: 3, since: { ...EMPTY, active: "b" } };
    expect(followed(hop, LESSONS, { ...EMPTY, active: "a" })).toBe(hop);
  });
});
