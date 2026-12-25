import { describe, expect, it } from "bun:test";

import type { RoleWindow } from "./menu-roles.ts";
import { windowRoles } from "./menu-roles.ts";

/** A window that records what its menu's roles asked of it. */
const recordingWindow = (fullscreen: boolean) => {
  const asked: string[] = [];
  const spelling: boolean[] = [];
  let zoomed = 0;
  const edit = (name: string) => () => {
    asked.push(name);
  };
  const window: RoleWindow = {
    close: edit("close"),
    isFullScreen: () => fullscreen,
    minimize: edit("minimize"),
    setFullScreen: (flag) => {
      asked.push(`fullscreen ${String(flag)}`);
    },
    webContents: {
      copy: edit("copy"),
      cut: edit("cut"),
      delete: edit("delete"),
      getZoomLevel: () => zoomed,
      paste: edit("paste"),
      pasteAndMatchStyle: edit("pasteAndMatchStyle"),
      redo: edit("redo"),
      reload: edit("reload"),
      reloadIgnoringCache: edit("reloadIgnoringCache"),
      selectAll: edit("selectAll"),
      session: {
        isSpellCheckerEnabled: () => spelling.at(-1) ?? true,
        setSpellCheckerEnabled: (enabled) => {
          spelling.push(enabled);
        },
      },
      setZoomLevel: (level) => {
        zoomed = level;
      },
      toggleDevTools: edit("toggleDevTools"),
      undo: edit("undo"),
    },
  };
  return { asked, spelling, window };
};

describe(windowRoles, () => {
  const roles = windowRoles(
    () => undefined,
    () => undefined,
  );

  it("makes a window fullscreen from Toggle Full Screen", () => {
    const { asked, window } = recordingWindow(false);
    roles.togglefullscreen(window);
    expect(asked).toEqual(["fullscreen true"]);
  });

  it("takes a fullscreen window out of it from Toggle Full Screen", () => {
    const { asked, window } = recordingWindow(true);
    roles.togglefullscreen(window);
    expect(asked).toEqual(["fullscreen false"]);
  });

  it("minimizes the window from Minimize", () => {
    const { asked, window } = recordingWindow(false);
    roles.minimize(window);
    expect(asked).toEqual(["minimize"]);
  });

  it("reloads the page from Reload, and past its cache from Force Reload", () => {
    const { asked, window } = recordingWindow(false);
    roles.reload(window);
    roles.forceReload(window);
    expect(asked).toEqual(["reload", "reloadIgnoringCache"]);
  });

  it("runs the Edit menu's roles at the page", () => {
    const { asked, window } = recordingWindow(false);
    roles.undo(window);
    roles.paste(window);
    roles.selectAll(window);
    expect(asked).toEqual(["undo", "paste", "selectAll"]);
  });

  it("does nothing with no window focused, as Electron", () => {
    roles.togglefullscreen(null);
    roles.minimize(null);
    roles.reload(null);
  });

  it("quits the app from Quit", () => {
    const quits: string[] = [];
    windowRoles(
      () => {
        quits.push("quit");
      },
      () => {
        quits.push("about");
      },
    ).quit();
    expect(quits).toEqual(["quit"]);
  });

  it("shows the about panel from About", () => {
    const shown: string[] = [];
    windowRoles(
      () => undefined,
      () => {
        shown.push("about");
      },
    ).about();
    expect(shown).toEqual(["about"]);
  });

  it("zooms the page by Electron's step, and back to none", () => {
    const { window } = recordingWindow(false);
    roles.zoomIn(window);
    roles.zoomIn(window);
    expect(window.webContents.getZoomLevel()).toBe(1);
    roles.zoomOut(window);
    expect(window.webContents.getZoomLevel()).toBe(0.5);
    roles.resetZoom(window);
    expect(window.webContents.getZoomLevel()).toBe(0);
  });

  it("turns spelling off and on from its role", () => {
    const { spelling, window } = recordingWindow(false);
    roles.toggleSpellChecker(window);
    roles.toggleSpellChecker(window);
    expect(spelling).toEqual([false, true]);
  });
});
