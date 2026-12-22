import { describe, expect, it } from "bun:test";
import { FakeDomicileHost } from "@domicile-desktop/sdk/fake-host";
import { act, renderHook } from "@testing-library/react";

import {
  stopSharing,
  useSharedWindows,
  workspacesShared,
} from "./shared-windows";
import { appWindowId, browserWindowId } from "./window";
import { NO_WINDOWS, reduceWindows, WindowAction } from "./window-state";

const cast = (id: number, ...sources: readonly object[]) => ({
  app_id: "us.zoom.Zoom",
  body: { sources },
  id,
  kind: "screen_cast",
});

const NOTES = { app_id: "", id: "app-3", title: "Notes", type: "window" };
const MEET = { id: "1", title: "Meet", type: "browser_window" };
const SCREEN = { description: "", name: "DP-1", type: "monitor" };

const capture = (fake: FakeDomicileHost, ...capturing: readonly object[]) => {
  fake.dispatch("portalrequests", {
    data: JSON.stringify({ capturing, items: [], type: "portal_requests" }),
  });
};

/** A desk with browser window 1 open, whose portals are listened to. */
const desk = (): FakeDomicileHost => {
  const fake = new FakeDomicileHost();
  fake.domicile.browser.open("https://example.com");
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
      capture(fake, {
        app_id: "",
        body: { file: "/a.webm", recorded_ms: 0, sources: [NOTES] },
        id: 7,
        kind: "recording",
      });
    });

    expect([...result.current]).toStrictEqual([]);
  });

  it("lists a browser window a page shares, not one a screenshot captures", () => {
    const fake = desk();
    const { result } = renderHook(() => useSharedWindows(fake.domicile));

    act(() => {
      fake.captureBrowser("1");
    });
    expect([...result.current]).toStrictEqual([]);

    act(() => {
      fake.shareBrowser("1");
    });
    expect([...result.current]).toStrictEqual([browserWindowId("1")]);
  });
});

describe("stopSharing", () => {
  it("ends every cast of a window, and no other", () => {
    const fake = desk();
    const { domicile } = fake;
    // Read first: the compositor's push is only kept once listened for.
    expect(domicile.portals.capturing).toBeUndefined();
    capture(fake, cast(5, NOTES), cast(6, MEET), cast(7, SCREEN, NOTES));

    stopSharing(domicile, appWindowId("app-3"));

    expect(
      fake.calls.filter(([name]) => name === "answerPortalRequest"),
    ).toStrictEqual([
      ["answerPortalRequest", 5, JSON.stringify({ kind: "stop" })],
      ["answerPortalRequest", 7, JSON.stringify({ kind: "stop" })],
    ]);
  });

  it("ends the shares of a browser window a page shares", () => {
    const fake = desk();
    fake.shareBrowser("1");

    stopSharing(fake.domicile, browserWindowId("1"));

    expect(fake.calls.at(-1)).toStrictEqual(["stopSharingBrowserWindow", "1"]);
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
