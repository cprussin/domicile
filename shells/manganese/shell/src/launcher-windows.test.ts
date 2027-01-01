import { describe, expect, it } from "bun:test";
import { ShellWindow } from "@domicile-desktop/manganese-window-management/window";
import { PreviewedWindow } from "@domicile-desktop/sdk/previewed-window";

import { launcherWindowsOf } from "./launcher-windows";

const page = (id: string, url: string, title: string) =>
  ShellWindow.Browser(id, url, title, undefined, false, false);

const NEWS = page("7", "https://news.example.com/front", "Front page");
const MAPS = page("8", "https://maps.example.com", "Maps");
const TERMINAL = { ...ShellWindow.App("3", "fish"), desktopId: "foot" };

/** `windows` as the launcher lists them, all on workspace 1. */
const listed = (
  windows: readonly ShellWindow[],
  recent: readonly string[] = [],
  activeId?: string,
  discarded: ReadonlySet<string> = new Set(),
) =>
  launcherWindowsOf(
    { activeId, recent, windows },
    () => "1",
    new Map([["foot", "foot.png"]]),
    (application) => (application === "foot" ? "Foot" : "An application"),
    discarded,
  );

describe("launcherWindowsOf", () => {
  it("lists each window on a workspace with its icon and what it is, leaving out the rest", () => {
    const stashed = ShellWindow.App("4", "scratch");
    const workspaces: Readonly<Partial<Record<string, string>>> = {
      "app:3": "1",
      "browser:7": "2",
    };

    expect(
      launcherWindowsOf(
        {
          activeId: undefined,
          recent: [],
          windows: [{ ...NEWS, profile: "work" }, TERMINAL, stashed],
        },
        (id) => workspaces[id],
        new Map([["foot", "foot.png"]]),
        () => "Foot",
        new Set(),
      ),
    ).toStrictEqual([
      {
        icon: undefined,
        id: "browser:7",
        isPage: true,
        isPrivate: false,
        picture: PreviewedWindow.Browser("7"),
        profile: "work",
        source: "news.example.com",
        title: "Front page",
        workspace: "2",
      },
      {
        icon: "foot.png",
        id: "app:3",
        isPage: false,
        isPrivate: false,
        picture: PreviewedWindow.App("3"),
        profile: undefined,
        source: "Foot",
        title: "fish",
        workspace: "1",
      },
    ]);
  });

  it("puts the last used first, then those never used, and the current one last", () => {
    const unused = page("9", "https://wiki.example.com", "Wiki");

    expect(
      listed(
        [unused, TERMINAL, NEWS, MAPS],
        [NEWS.id, MAPS.id, TERMINAL.id],
        NEWS.id,
      ).map(({ id }) => id),
    ).toStrictEqual([MAPS.id, TERMINAL.id, unused.id, NEWS.id]);
  });

  it("names an untitled window by its application or site alone", () => {
    expect(listed([{ ...TERMINAL, title: "" }])).toMatchObject([
      { source: undefined, title: "Foot" },
    ]);
    expect(listed([ShellWindow.App("5", "")])).toMatchObject([
      { source: undefined, title: "An application" },
    ]);
    expect(listed([page("9", "https://wiki.example.com", "")])).toMatchObject([
      { source: undefined, title: "wiki.example.com" },
    ]);
  });

  it("gives a page that is not on the web no site", () => {
    expect(
      listed([
        page("8", "", ""),
        page("9", "chrome-extension://abcdef/options.html", "Options"),
      ]),
    ).toMatchObject([
      { isPage: true, source: undefined, title: "about:blank" },
      { isPage: true, source: undefined, title: "Options" },
    ]);
  });

  it("counts neither an app's window nor an extension's popup as a page", () => {
    expect(
      listed([
        { ...NEWS, appId: "foot", isApp: true },
        { ...MAPS, popupWindow: 4 },
      ]),
    ).toMatchObject([
      { icon: "foot.png", isPage: false, source: "Foot" },
      { isPage: false, source: "maps.example.com" },
    ]);
  });

  it("gives a page unloaded to save memory no picture, which would load it again", () => {
    expect(
      listed([NEWS, MAPS], [], undefined, new Set([NEWS.id])),
    ).toMatchObject([
      { id: NEWS.id, picture: undefined },
      { id: MAPS.id, picture: PreviewedWindow.Browser("8") },
    ]);
  });

  it("marks a private page private", () => {
    expect(listed([{ ...NEWS, isPrivate: true }])).toMatchObject([
      { isPage: true, isPrivate: true },
    ]);
  });
});
