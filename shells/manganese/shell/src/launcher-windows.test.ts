import { describe, expect, it } from "bun:test";
import { ShellWindow } from "@domicile-desktop/manganese-window-management/window";

import { launcherWindowsOf } from "./launcher-windows";

describe("launcherWindowsOf", () => {
  it("lists each window on a workspace with its icon and site, leaving out the rest", () => {
    const news = ShellWindow.Browser(
      "7",
      "https://news.example.com/front",
      "Front page",
      undefined,
      false,
      false,
    );
    const terminal = { ...ShellWindow.App("3", "fish"), desktopId: "foot" };
    const stashed = ShellWindow.App("4", "scratch");
    const workspaces: Readonly<Partial<Record<string, string>>> = {
      "app:3": "1",
      "browser:7": "2",
    };

    expect(
      launcherWindowsOf(
        [news, terminal, stashed],
        (id) => workspaces[id],
        new Map([["foot", "foot.png"]]),
      ),
    ).toStrictEqual([
      {
        icon: undefined,
        id: "browser:7",
        site: "news.example.com",
        title: "Front page",
        workspace: "2",
      },
      {
        icon: "foot.png",
        id: "app:3",
        site: undefined,
        title: "fish",
        workspace: "1",
      },
    ]);
  });

  it("gives a blank page no site", () => {
    const blank = ShellWindow.Browser("8", "", "", undefined, false, false);

    expect(launcherWindowsOf([blank], () => "1", new Map())).toStrictEqual([
      {
        icon: undefined,
        id: "browser:8",
        site: undefined,
        title: "about:blank",
        workspace: "1",
      },
    ]);
  });
});
