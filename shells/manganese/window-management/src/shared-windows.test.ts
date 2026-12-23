import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { Captured, Capturing } from "@domicile-desktop/sdk/portal";
import { act, renderHook } from "@testing-library/react";

import {
  stopSharing,
  useSharedWindows,
  workspacesShared,
} from "./shared-windows";
import { appWindowId, browserWindowId } from "./window";
import { NO_WINDOWS, reduceWindows, WindowAction } from "./window-state";

const cast = (id: number, ...sources: readonly Captured[]) =>
  Capturing.ScreenCast({ appId: "us.zoom.Zoom", id }, { sources });

const NOTES = Captured.Window({ appId: "", id: "app-3", title: "Notes" });
const MEET = Captured.BrowserWindow({ id: "1", title: "Meet" });
const SCREEN = Captured.Monitor({ description: "", name: "DP-1" });

const capture = (fake: FakeDesktop, ...capturing: readonly Capturing[]) => {
  fake.set({ portals: { capturing } });
};

/** A page shares browser window `id`, as on a call. */
const share = (fake: FakeDesktop, id: string) => {
  fake.changeBrowser(id, { isCaptured: true, isShared: true });
};

/** A desk with browser window 1 open. */
const desk = (): FakeDesktop => {
  const fake = new FakeDesktop();
  fake.openBrowser("https://example.com");
  return fake;
};

describe("useSharedWindows", () => {
  it("lists the windows applications cast, not a whole screen", () => {
    const fake = desk();
    const { result } = renderHook(() => useSharedWindows(fake.domicile));
    expect([...result.current]).toStrictEqual([]);

    act(() => {
      capture(fake, cast(5, NOTES, SCREEN), cast(6, MEET));
    });
    expect([...result.current]).toStrictEqual([
      appWindowId("app-3"),
      browserWindowId("1"),
    ]);

    act(() => {
      capture(fake);
    });
    expect([...result.current]).toStrictEqual([]);
  });

  it("leaves out the user's own screen recording", () => {
    const fake = desk();
    const { result } = renderHook(() => useSharedWindows(fake.domicile));

    act(() => {
      capture(
        fake,
        Capturing.Recording(
          { appId: "", id: 7 },
          {
            file: "/a.webm",
            recordedMs: 0,
            runningSinceMs: undefined,
            sources: [NOTES],
          },
        ),
      );
    });

    expect([...result.current]).toStrictEqual([]);
  });

  it("lists a browser window a page shares, not one a screenshot captures", () => {
    const fake = desk();
    const { result } = renderHook(() => useSharedWindows(fake.domicile));

    act(() => {
      fake.changeBrowser("1", { isCaptured: true });
    });
    expect([...result.current]).toStrictEqual([]);

    act(() => {
      share(fake, "1");
    });
    expect([...result.current]).toStrictEqual([browserWindowId("1")]);
  });
});

describe("stopSharing", () => {
  it("ends every cast of a window, and no other", () => {
    const fake = desk();
    capture(fake, cast(5, NOTES), cast(6, MEET), cast(7, SCREEN, NOTES));

    stopSharing(fake.domicile, appWindowId("app-3"));

    expect(
      fake.calls.filter(([name]) => name === "portals.stopCapturing"),
    ).toStrictEqual([
      ["portals.stopCapturing", 5],
      ["portals.stopCapturing", 7],
    ]);
  });

  it("ends the shares of a browser window a page shares", () => {
    const fake = desk();
    share(fake, "1");

    stopSharing(fake.domicile, browserWindowId("1"));

    expect(fake.calls.at(-1)).toStrictEqual(["browser.stopSharing", "1"]);
  });
});

describe("workspacesShared", () => {
  it("names each workspace with a shared window", () => {
    const state = [
      WindowAction.AppAppeared("kitty", "kitty"),
      WindowAction.WorkspaceSelected("3"),
      WindowAction.AppAppeared("foot", "foot"),
    ].reduce(reduceWindows, NO_WINDOWS);

    expect(
      workspacesShared(state, new Set([appWindowId("foot")])),
    ).toStrictEqual(["3"]);
  });
});
