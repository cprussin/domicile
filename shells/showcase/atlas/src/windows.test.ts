import { describe, expect, it } from "bun:test";
import type { Box } from "@domicile-desktop/sdk/desktop/windows";
import { fakeWindow } from "@domicile-desktop/sdk/fake-desktop";
import { openWindows } from "@domicile-desktop/showcase-kit/open-window";

import { keeping, shareIn, withWindows } from "./windows";

const windows = (...clients: Parameters<typeof fakeWindow>[]) =>
  openWindows(
    clients.map((client) => fakeWindow(...client)),
    [],
    (name) => ({ icon: undefined, name }),
  );

const AROUND = { x: 3000, y: 2000 };
const NONE: ReadonlyMap<string, Box> = new Map();
const MOST = { height: 700, width: 1000 };

describe("withWindows", () => {
  it("leaves a window where it is", () => {
    const box = { height: 10, width: 10, x: 1, y: 2 };
    const spots = new Map([["app:one", box]]);
    expect(withWindows(spots, windows(["one"]), NONE, AROUND, MOST, [])).toBe(
      spots,
    );
  });

  it("opens a dialog over its window", () => {
    const spots = withWindows(
      new Map(),
      windows(
        ["one", { height: 400, width: 600 }],
        ["ask", { dialog: true, height: 200, transientFor: "one", width: 200 }],
      ),
      NONE,
      AROUND,
      MOST,
      [],
    );
    expect(spots.get("app:ask")).toEqual({
      height: 200,
      width: 200,
      x: 2900,
      y: 1900,
    });
  });

  it("opens none larger than the view, or over what is written", () => {
    const note = { height: 100, width: 200, x: 2900, y: 1950 };
    const box = withWindows(
      new Map(),
      windows(["one", { height: 4000, width: 4000 }]),
      NONE,
      AROUND,
      MOST,
      [note],
    ).get("app:one");
    expect(box).toMatchObject(MOST);
    expect(box === undefined ? 1 : shareIn(note, box)).toBe(0);
  });
});

describe("keeping", () => {
  const box = { height: 10, width: 10, x: 1, y: 2 };

  it("keeps where a window is by the compositor's id", () => {
    expect(
      keeping(
        [["old", box]],
        windows(["one", { toplevelId: "new" }]),
        new Map([["app:one", { ...box, x: 5 }]]),
      ),
    ).toEqual([
      ["old", box],
      ["new", { ...box, x: 5 }],
    ]);
  });

  it("waits for a window the compositor has not listed", () => {
    expect(keeping([], windows(["one"]), new Map([["app:one", box]]))).toEqual(
      [],
    );
  });
});
