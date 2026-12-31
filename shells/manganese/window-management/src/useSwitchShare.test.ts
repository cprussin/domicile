import { afterEach, describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import {
  Captured,
  Capturing,
  CastSourceKind,
} from "@domicile-desktop/sdk/portal";
import { createToastManager } from "@domicile-desktop/sdk-component-library/Toaster";
import { fakeDesktop } from "@domicile-desktop/system-apps/fake-desktop";
import { act, cleanup, renderHook } from "@testing-library/react";

import { useSwitchShare } from "./useSwitchShare";
import { ShellWindow } from "./window";

afterEach(cleanup);

const NOTES = Captured.Window({ appId: "", id: "app-3", title: "Notes" });
const TERMINAL = Captured.Window({ appId: "", id: "app-4", title: "Terminal" });
const MEET = Captured.BrowserWindow({ id: "1", title: "Meet" });
const SCREEN = Captured.Monitor({ description: "", name: "DP-1" });

const cast = (id: number, ...sources: readonly Captured[]) =>
  Capturing.ScreenCast({ appId: "us.zoom.Zoom", id }, { sources });

/** The hook on a desk with `capturing`, and what it asks and says. */
const sharing = async (...capturing: readonly Capturing[]) => {
  const fake = new FakeDesktop();
  fake.set({ portals: { capturing } });
  const { apps, dbus } = fakeDesktop({});
  const desktop = { ...fake.domicile, apps, dbus };
  const notices = createToastManager();
  const said: string[] = [];
  const closed: string[] = [];
  const pressed: { last: (() => void) | undefined } = { last: undefined };
  notices[" subscribe"](({ action, options }) => {
    if (action === "add") {
      said.push(String(options.title));
      pressed.last = options.data?.action?.onClick;
    } else if (action === "close") {
      closed.push(String(options.id));
    }
  });
  const { result } = renderHook(() => useSwitchShare(desktop, notices));
  // The application's name is read.
  await act(() => Promise.resolve());
  return {
    closed,
    result,
    said,
    shares: (...now: readonly Capturing[]) => {
      act(() => {
        fake.set({ portals: { capturing: now } });
      });
    },
    switchBack: () => {
      act(() => {
        pressed.last?.();
      });
    },
    switched: () =>
      fake.calls
        .filter(([name]) => name === "portals.switchCast")
        .map(([, ...args]) => args),
  };
};

const MEET_WINDOW = ShellWindow.Browser(
  "1",
  "https://meet.test/",
  "Meet",
  undefined,
  false,
  false,
);
const TERMINAL_WINDOW = ShellWindow.App("app-4", "Terminal");

describe("useSwitchShare", () => {
  it("moves the latest share of one window, and says who sees it", async () => {
    const { result, said, shares, switched } = await sharing(
      cast(4, MEET),
      cast(5, NOTES),
    );
    expect(result.current.offered).toBe(true);

    act(() => {
      result.current.switchTo(TERMINAL_WINDOW);
    });
    expect(switched()).toStrictEqual([
      [5, { id: "app-4", kind: CastSourceKind.Window }],
    ]);
    expect(said).toStrictEqual([]);

    shares(cast(4, MEET), cast(5, TERMINAL));
    expect(said).toStrictEqual(["Zoom now sees Terminal"]);
  });

  it("switches back to the window before", async () => {
    const { result, shares, switchBack, switched } = await sharing(
      cast(5, MEET),
    );
    act(() => {
      result.current.switchTo(TERMINAL_WINDOW);
    });
    shares(cast(5, TERMINAL));

    switchBack();

    expect(switched().at(-1)).toStrictEqual([
      5,
      { id: "1", kind: CastSourceKind.BrowserWindow, title: "Meet" },
    ]);
  });

  it("moves the share to a browser window, by its title", async () => {
    const { result, switched } = await sharing(cast(5, NOTES));
    act(() => {
      result.current.switchTo(MEET_WINDOW);
    });

    expect(switched()).toStrictEqual([
      [5, { id: "1", kind: CastSourceKind.BrowserWindow, title: "Meet" }],
    ]);
  });

  it("takes its notice down once the share ends", async () => {
    const { closed, result, shares } = await sharing(cast(5, NOTES));
    act(() => {
      result.current.switchTo(TERMINAL_WINDOW);
    });
    shares(cast(5, TERMINAL));
    expect(closed).toHaveLength(0);

    shares();

    expect(closed).toHaveLength(1);
    expect(result.current.offered).toBe(false);
  });

  it("leaves a screen and several windows as they are", async () => {
    const { result, switched } = await sharing(
      cast(5, SCREEN),
      cast(6, NOTES, TERMINAL),
    );

    expect(result.current.offered).toBe(false);
    act(() => {
      result.current.switchTo(TERMINAL_WINDOW);
    });
    expect(switched()).toStrictEqual([]);
  });
});
