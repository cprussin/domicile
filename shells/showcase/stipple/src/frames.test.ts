import { describe, expect, it } from "bun:test";
import type { Box } from "@domicile-desktop/sdk/desktop/windows";
import {
  fakeBrowserWindow,
  fakeWindow,
} from "@domicile-desktop/sdk/fake-desktop";
import { openWindows } from "@domicile-desktop/showcase-kit/open-window";

import { frameBox, reachable, toggled, withFrames } from "./frames";

const SCREEN = { height: 900, name: "A", width: 1440, x: 0, y: 0 };
const named = (name: string) => ({ icon: undefined, name });

const opened = (...clients: Parameters<typeof fakeWindow>[]) =>
  openWindows(
    clients.map(([appId, fields]) => fakeWindow(appId, fields)),
    [],
    named,
  );

describe("withFrames", () => {
  it("gives a new window a frame around the size it drew at", () => {
    const frames = withFrames(
      new Map(),
      opened(["a", { height: 300, width: 400 }]),
      SCREEN,
    );
    const frame = frames.get("app:a");
    expect(frame?.box).toMatchObject({ height: 334, width: 404 });
    expect(frame?.box.y).toBeGreaterThanOrEqual(32);
  });

  it("keeps the frames there are, and drops a closed window's", () => {
    const before = withFrames(new Map(), opened(["a"], ["b"]), SCREEN);
    const after = withFrames(before, opened(["b"], ["c"]), SCREEN);
    expect([...after.keys()]).toEqual(["app:b", "app:c"]);
    expect(after.get("app:b")).toBe(before.get("app:b"));
    expect(withFrames(after, opened(["b"], ["c"]), SCREEN)).toBe(after);
  });

  it("opens a dialog in the middle of the window it is for", () => {
    const frames = withFrames(
      withFrames(new Map(), opened(["a", { height: 600, width: 800 }]), SCREEN),
      opened(
        ["a", { height: 600, width: 800 }],
        ["b", { dialog: true, height: 100, transientFor: "a", width: 200 }],
      ),
      SCREEN,
    );
    const over = frames.get("app:a")?.box;
    const dialog = frames.get("app:b")?.box;
    expect(dialog?.x).toBe((over?.x ?? 0) + (804 - 204) / 2);
  });

  it("opens a page big enough to read", () => {
    const frames = withFrames(
      new Map(),
      openWindows([], [fakeBrowserWindow("1", "https://a.example/")], named),
      SCREEN,
    );
    expect(frames.get("page:1")?.box.width).toBeGreaterThan(700);
  });
});

const BOX = { height: 300, width: 400, x: 50, y: 60 };
const BELOW = { ...SCREEN, name: "B", y: 900 };

/** Where a window at `at` is drawn on `screens`. */
const drawnAt = (
  at: Pick<Box, "x" | "y">,
  screens: Parameters<typeof reachable>[1],
) => {
  const frame = {
    box: { ...BOX, ...at },
    fullscreen: false,
    shaded: false,
    zoomed: false,
  };
  const box = reachable(new Map([["a", frame]]), screens).get("a")?.box;
  return { x: box?.x, y: box?.y };
};

describe("a frame", () => {
  const frame = {
    box: BOX,
    fullscreen: false,
    shaded: false,
    zoomed: false,
  };

  it("is only its title bar while shaded", () => {
    expect(frameBox({ ...frame, shaded: true }, SCREEN)).toEqual({
      height: 32,
      width: 400,
      x: 50,
      y: 60,
    });
  });

  it("fills the screen under the menu bar, or all of it", () => {
    expect(frameBox({ ...frame, zoomed: true }, SCREEN)).toEqual({
      height: 868,
      width: 1440,
      x: 0,
      y: 32,
    });
    expect(
      frameBox({ ...frame, fullscreen: true, shaded: true }, SCREEN),
    ).toEqual({ height: 900, width: 1440, x: 0, y: 0 });
  });

  it("goes back to its own box after a zoom", () => {
    const frames = new Map([["a", frame]]);
    const twice = toggled(toggled(frames, "a", "zoomed"), "a", "zoomed");
    expect(twice.get("a")).toEqual(frame);
  });

  it("keeps its title bar below the menu bar of the screen it is on", () => {
    expect(drawnAt({ x: 50, y: -200 }, [SCREEN])).toEqual({ x: 50, y: 32 });
    expect(drawnAt({ x: 50, y: 905 }, [SCREEN, BELOW])).toEqual({
      x: 50,
      y: 932,
    });
  });

  it("keeps enough of its title bar on its screen to drag it back by", () => {
    expect(drawnAt({ x: 1430, y: 890 }, [SCREEN])).toEqual({
      x: 1440 - 64,
      y: 900 - 32,
    });
  });

  it("comes to a screen that is left, and goes back with its own", () => {
    const frames = new Map([["a", { ...frame, box: { ...BOX, x: 1600 } }]]);
    const beside = { ...SCREEN, name: "B", x: 1440 };
    expect(reachable(frames, [SCREEN]).get("a")?.box.x).toBe(1440 - 400);
    expect(reachable(frames, [SCREEN, beside]).get("a")?.box.x).toBe(1600);
  });
});
