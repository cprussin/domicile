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
    fake,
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
    expect(result.current.canSwitchTo(TERMINAL_WINDOW)).toBe(true);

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
    expect(result.current.canSwitchTo(TERMINAL_WINDOW)).toBe(false);
  });

  it("leaves a screen and several windows as they are", async () => {
    const { result, switched } = await sharing(
      cast(5, SCREEN),
      cast(6, NOTES, TERMINAL),
    );

    expect(result.current.canSwitchTo(TERMINAL_WINDOW)).toBe(false);
    act(() => {
      result.current.switchTo(TERMINAL_WINDOW);
    });
    expect(switched()).toStrictEqual([]);
  });

  describe("of a page's share of a browser window", () => {
    const pages = async () => {
      const shared = await sharing();
      act(() => {
        shared.fake.openBrowser("https://meet.test/");
        shared.fake.openBrowser("https://news.test/");
        shared.fake.changeBrowser("1", {
          isShared: true,
          isShareSwitchable: true,
          title: "Meet",
        });
        shared.fake.changeBrowser("2", { title: "News" });
      });
      return shared;
    };
    const page = (id: string, title: string) => ({
      id,
      kind: CastSourceKind.BrowserWindow as const,
      title,
    });
    const NEWS_WINDOW = ShellWindow.Browser(
      "2",
      "https://news.test/",
      "News",
      undefined,
      false,
      false,
    );

    it("moves it to another browser window, and back", async () => {
      const { fake, result, said, switchBack } = await pages();
      expect(result.current.canSwitchTo(NEWS_WINDOW)).toBe(true);

      act(() => {
        result.current.switchTo(NEWS_WINDOW);
      });
      expect(said).toStrictEqual(["A web page now sees News"]);

      switchBack();
      expect(
        fake.calls.filter(([name]) => name === "browser.switchSharing"),
      ).toStrictEqual([
        ["browser.switchSharing", "1", page("2", "News")],
        ["browser.switchSharing", "2", page("1", "Meet")],
      ]);
    });

    it("moves it to an app's window, which the desktop then casts", async () => {
      const { fake, result, said, switchBack } = await pages();
      expect(result.current.canSwitchTo(TERMINAL_WINDOW)).toBe(true);

      act(() => {
        result.current.switchTo(TERMINAL_WINDOW);
      });
      expect(said).toStrictEqual([]);
      act(() => {
        fake.set({
          portals: {
            capturing: [cast(9, TERMINAL)],
          },
        });
      });
      expect(said).toStrictEqual(["A web page now sees Terminal"]);

      switchBack();
      expect(fake.calls.at(-1)).toStrictEqual([
        "portals.switchCast",
        9,
        { id: "1", kind: CastSourceKind.BrowserWindow, title: "Meet" },
      ]);
    });

    it("isn't offered on an app's page that shows views", async () => {
      const { fake, result } = await pages();
      act(() => {
        fake.openBrowser("https://view.test/");
        fake.changeBrowser("3", { parent: "2" });
      });

      expect(result.current.canSwitchTo(NEWS_WINDOW)).toBe(false);
    });

    it("isn't offered when the page keeps its share on one window", async () => {
      const { fake, result } = await pages();
      act(() => {
        fake.changeBrowser("1", { isShareSwitchable: false });
      });

      expect(result.current.canSwitchTo(NEWS_WINDOW)).toBe(false);
    });
  });
});
