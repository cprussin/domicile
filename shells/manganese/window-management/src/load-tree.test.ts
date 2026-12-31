import { describe, expect, it } from "bun:test";

import { Direction } from "./direction";
import { answerQuery, Query } from "./keyboard/query";
import type { ListedIds } from "./listed-ids";
import { openTree } from "./load-tree";
import type { SavedTree } from "./saved-tree";
import { parseSavedTree } from "./saved-tree";
import { Layout, LayoutNode } from "./tree/node";
import { windowsOf } from "./tree/tiling";
import { appWindowId } from "./window";
import type { WindowState } from "./window-state";
import {
  activeIdOf,
  currentOn,
  NO_WINDOWS,
  reduceWindows,
  WindowAction,
  workspaceNamed,
} from "./window-state";
import { focusedOn, windowsOn } from "./workspace";

const APP = appWindowId;
const DP1 = {
  box: { height: 1080, width: 1920, x: 0, y: 0 },
  name: "DP-1",
};
const DP2 = {
  box: { height: 1440, width: 2560, x: 1920, y: 0 },
  name: "DP-2",
};

const reduce = (
  state: WindowState,
  ...actions: readonly WindowAction[]
): WindowState => actions.reduce(reduceWindows, state);

/** A desk of `screens` with these clients open as tabs on workspace 1. */
const desk = (
  appIds: readonly string[],
  screens: readonly (typeof DP1)[] = [DP1],
): WindowState =>
  reduce(
    NO_WINDOWS,
    WindowAction.ScreensDescribed(screens),
    ...appIds.map((appId) => WindowAction.AppAppeared(appId, appId)),
  );

/** The desk's windows as the compositor lists them on its `run`th start. */
const listedOn = ({ windows }: WindowState, run: number): ListedIds =>
  new Map(windows.map(({ id }) => [id, `run ${String(run)} ${id}`]));

/** What `get-tree` prints of `state`, read back. */
const printed = (state: WindowState, listed: ListedIds): SavedTree =>
  parseSavedTree(answerQuery(Query.Tree, state, listed)).match({
    Err: (error) => {
      throw new Error(error);
    },
    Ok: (tree) => tree,
  });

/** What `get-tree` prints of `state`, by the desk's ids. */
const saved = (state: WindowState): SavedTree =>
  openTree(state, listedOn(state, 1), printed(state, listedOn(state, 1))).tree;

const loaded = (state: WindowState, tree: SavedTree): WindowState =>
  reduce(state, WindowAction.TreeLoaded(tree));

/** The tree with only workspace `name` in it, and no screens. */
const onlyWorkspace = (tree: SavedTree, name: string): SavedTree => ({
  focusedScreen: undefined,
  scratchpad: [],
  screens: [],
  workspaces: tree.workspaces.filter(
    ({ workspace }) => workspace.name === name,
  ),
});

/** Tabs a and b above c, 52/48, a floating group, two screens and a scratchpad. */
const arranged = (): WindowState =>
  reduce(
    desk(["a", "b", "c", "d", "e", "f", "g"], [DP1, DP2]),
    WindowAction.WindowSentToScratchpad(),
    WindowAction.WindowSentToWorkspace("5"),
    WindowAction.FloatToggled(),
    WindowAction.WindowGrown(Direction.Right),
    WindowAction.WindowSelected(APP("d")),
    WindowAction.WindowSentToWorkspace("2"),
    WindowAction.WindowSelected(APP("c")),
    WindowAction.WindowStepped(Direction.Down),
    WindowAction.WindowGrown(Direction.Down),
    WindowAction.WorkspaceSelected("2"),
    WindowAction.FullscreenToggled(false),
    WindowAction.WindowSelected(APP("a")),
    WindowAction.ParentFocused(),
  );

describe("a loaded tree", () => {
  it("leaves the desk it was read from as it was", () => {
    const state = arranged();

    expect(loaded(state, saved(state))).toEqual(state);
  });

  it("puts a desk whose arrangement a reload lost back as it was", () => {
    const state = arranged();
    const reloaded = desk(["c", "g", "a", "f", "b", "e", "d"], [DP1, DP2]);

    const after = loaded(reloaded, saved(state));

    expect(JSON.parse(answerQuery(Query.Tree, after, new Map()))).toStrictEqual(
      JSON.parse(
        answerQuery(
          Query.Tree,
          { ...state, windows: after.windows },
          new Map(),
        ),
      ),
    );
  });

  it("leaves out a window that is not open, and says which", () => {
    const state = arranged();
    const reloaded = desk(["a", "b", "d", "e", "f"], [DP1, DP2]);

    const { notOpen, tree } = openTree(
      reloaded,
      listedOn(reloaded, 1),
      printed(state, listedOn(state, 1)),
    );
    const after = loaded(reloaded, tree);

    expect(notOpen).toStrictEqual([`run 1 ${APP("c")}`, `run 1 ${APP("g")}`]);
    expect(windowsOf(workspaceNamed(after, "1").tiling)).toStrictEqual([
      APP("a"),
      APP("b"),
    ]);
    expect(after.scratchpad).toStrictEqual([]);
  });

  it("leaves out a window that closes as it loads", () => {
    const after = loaded(desk(["a"]), saved(desk(["a", "b"])));

    expect(windowsOn(workspaceNamed(after, "1"))).toStrictEqual([APP("a")]);
  });

  it("moves no window that has the id of one from before a restart", () => {
    const before = reduce(
      desk(["app-1", "app-2"]),
      WindowAction.WindowSentToWorkspace("5"),
      WindowAction.WindowSentToScratchpad(),
    );
    const after = desk(["app-1", "app-2"]);

    for (const listed of [listedOn(before, 1), new Map()]) {
      const { notOpen, tree } = openTree(
        after,
        listedOn(after, 2),
        printed(before, listed),
      );

      expect(notOpen).toHaveLength(2);
      expect(loaded(after, tree).workspaces).toStrictEqual(after.workspaces);
    }
  });

  it("counts a window its app hid as not open", () => {
    const listed = (isHidden: boolean) =>
      WindowAction.BrowserWindowsListed([
        {
          agent: undefined,
          appId: "",
          extensionWindow: undefined,
          height: 0,
          id: "7",
          ignoresPointer: false,
          isApp: true,
          isCaptured: false,
          isDiscarded: false,
          isHidden,
          isPrivate: false,
          isShared: false,
          isShareSwitchable: false,
          menu: undefined,
          menuBarAutoHide: false,
          menuBarVisible: true,
          messageBox: undefined,
          opener: undefined,
          parent: undefined,
          partition: "",
          pid: undefined,
          popupMenu: undefined,
          popupWindow: undefined,
          profile: "default",
          shape: undefined,
          title: "Chat",
          toplevelId: undefined,
          urgent: false,
          url: "https://chat.example.com",
          wantsFullscreen: false,
          wantsMaximized: false,
          wantsMinimized: false,
          width: 0,
          x: 0,
          y: 0,
        },
      ]);
    const shown = reduce(desk([]), listed(false));
    const hidden = reduce(shown, listed(true));

    const ids = listedOn(shown, 1);
    expect(openTree(hidden, ids, printed(shown, ids)).notOpen).toStrictEqual([
      "run 1 browser:7",
    ]);
    expect(
      windowsOn(workspaceNamed(loaded(hidden, saved(shown)), "1")),
    ).toStrictEqual([]);
  });

  describe("windows it leaves out", () => {
    it("keeps them on their workspace, tiled as tabs beside its focus", () => {
      const tree = saved(desk(["a", "b"]));

      const after = loaded(desk(["x", "a", "b", "y"]), tree);

      const { tiling } = workspaceNamed(after, "1");
      expect(windowsOf(tiling)).toStrictEqual([
        APP("a"),
        APP("b"),
        APP("x"),
        APP("y"),
      ]);
      expect(tiling.root).toMatchObject({ layout: Layout.Tabbed });
      expect(activeIdOf(after)).toBe(APP("b"));
    });

    it("keeps their arrangement on a workspace it tiles nothing on", () => {
      const state = reduce(
        desk(["x", "y"]),
        WindowAction.WindowStepped(Direction.Down),
      );

      const after = loaded(state, saved(desk([])));

      expect(after.workspaces).toStrictEqual(state.workspaces);
    });

    it("keeps their floats where they were, under its own", () => {
      const floating = (...appIds: readonly string[]) =>
        appIds.reduce(
          (state, appId) =>
            reduce(
              state,
              WindowAction.AppAppeared(appId, appId),
              WindowAction.FloatToggled(),
              WindowAction.ModeSwapped(),
            ),
          desk(["a"]),
        );
      const state = floating("b", "x");

      const after = loaded(state, saved(floating("b")));

      const { floats } = workspaceNamed(after, "1");
      expect(windowsOn(workspaceNamed(after, "1"))).toStrictEqual([
        APP("a"),
        APP("x"),
        APP("b"),
      ]);
      expect(floats[0]).toEqual(
        workspaceNamed(state, "1").floats[1] ?? expect.unreachable(),
      );
      expect(focusedOn(workspaceNamed(after, "1"))).toBe(APP("a"));
    });

    it("keeps them in the scratchpad, behind its own", () => {
      const stowed = (...appIds: readonly string[]) =>
        reduce(
          desk(appIds),
          ...appIds.map(() => WindowAction.WindowSentToScratchpad()),
        );

      expect(
        loaded(stowed("a", "b", "c"), saved(stowed("a", "c"))).scratchpad,
      ).toStrictEqual([APP("c"), APP("a"), APP("b")]);
    });
  });

  it("lays out one workspace alone, taking its windows from the others", () => {
    const tree = onlyWorkspace(saved(arranged()), "1");
    const state = reduce(
      desk(["a", "b", "c", "x"], [DP1, DP2]),
      WindowAction.WindowSelected(APP("c")),
      WindowAction.WindowSentToWorkspace("2"),
      WindowAction.WindowSelected(APP("b")),
      WindowAction.WindowSentToWorkspace("4"),
    );

    const after = loaded(state, tree);

    expect(windowsOn(workspaceNamed(after, "2"))).toStrictEqual([]);
    expect(windowsOn(workspaceNamed(after, "4"))).toStrictEqual([]);
    expect(windowsOn(workspaceNamed(after, "1")).toSorted()).toStrictEqual(
      ["a", "b", "c", "x"].map((appId) => APP(appId)),
    );
    expect(after.screens).toStrictEqual(state.screens);
  });

  describe("fullscreen", () => {
    const page = (fullscreen: boolean) =>
      WindowAction.PageFullscreened(APP("a"), fullscreen);

    it("does not fill the screen with a page that has left fullscreen", () => {
      const tree = saved(reduce(desk(["a"]), page(true)));

      expect(
        workspaceNamed(loaded(desk(["a"]), tree), "1").fullscreen,
      ).toBeUndefined();
    });

    it("keeps a page that is still fullscreen without its bar", () => {
      const filled = reduce(desk(["a"]), WindowAction.FullscreenToggled(false));

      expect(
        workspaceNamed(loaded(reduce(filled, page(true)), saved(filled)), "1")
          .fullscreen,
      ).toStrictEqual({ bare: true, global: false, id: APP("a"), up: 0 });
    });

    it("gives the bar back to a window whose page has left fullscreen", () => {
      const filled = reduce(desk(["a"]), WindowAction.FullscreenToggled(false));

      expect(
        workspaceNamed(loaded(filled, saved(reduce(filled, page(true)))), "1")
          .fullscreen,
      ).toStrictEqual({ global: false, id: APP("a"), up: 0 });
    });
  });

  describe("on other screens", () => {
    it("shows its workspaces on the screens in their place", () => {
      const tree = saved(
        reduce(desk([], [DP1, DP2]), WindowAction.WorkspaceSelected("4")),
      );
      const renamed = [
        { ...DP1, name: "eDP-1" },
        { ...DP2, name: "HDMI-1" },
      ];

      const after = loaded(desk([], renamed), tree);

      expect(currentOn(after, "eDP-1")).toBe("4");
      expect(currentOn(after, "HDMI-1")).toBe("2");
      expect(after.focused).toBe("eDP-1");
    });

    it("never shows a workspace twice", () => {
      // DP-1 takes the workspace eDP-1 shows, so eDP-1 takes DP-1's.
      const tree = saved(reduce(desk([]), WindowAction.WorkspaceSelected("2")));

      const after = loaded(desk([], [DP1, { ...DP2, name: "eDP-1" }]), tree);

      expect(currentOn(after, "DP-1")).toBe("2");
      expect(currentOn(after, "eDP-1")).toBe("1");
    });

    /** Window a floating at `box` on DP-1. */
    const floatingAt = (box: typeof DP1.box) =>
      reduce(
        desk(["a"]),
        WindowAction.FloatToggled(),
        WindowAction.WindowResized(APP("a"), box),
      );
    const small = {
      ...DP1,
      box: { height: 540, width: 960, x: 0, y: 0 },
    };

    it("keeps a float's place on a screen of another size, inside it", () => {
      const onto = (box: typeof DP1.box) =>
        workspaceNamed(
          loaded(desk(["a"], [small]), saved(floatingAt(box))),
          "1",
        ).floats;

      // The middle stays the middle.
      expect(onto({ height: 280, width: 400, x: 760, y: 400 })).toMatchObject([
        { height: 280, width: 400, x: 280, y: 130 },
      ]);
      // One too big for the screen fills it.
      expect(onto({ height: 1000, width: 1800, x: 100, y: 50 })).toMatchObject([
        { height: 540, width: 960, x: 0, y: 0 },
      ]);
      // One in the corner stays in the corner.
      expect(onto({ height: 280, width: 400, x: 1520, y: 800 })).toMatchObject([
        { x: 560, y: 260 },
      ]);
    });

    it("hangs a scratchpad window from the top of the screen it lands on", () => {
      const brought = (screen: typeof DP1) =>
        reduce(
          desk(["a"], [screen]),
          WindowAction.WindowSentToScratchpad(),
          WindowAction.ScratchpadShown(),
        );

      expect(loaded(brought(small), saved(brought(DP1))).workspaces).toEqual(
        brought(small).workspaces,
      );
    });

    it("keeps a scratchpad window over the fullscreen one it opened over", () => {
      const brought = reduce(
        desk(["a", "b"]),
        WindowAction.WindowSentToScratchpad(),
        WindowAction.FullscreenToggled(false),
        WindowAction.ScratchpadShown(),
      );

      expect(
        workspaceNamed(loaded(desk(["a", "b"], [small]), saved(brought)), "1")
          .floats,
      ).toMatchObject([{ overFullscreen: true }]);
    });

    it("leaves a float hanging off a screen of the same size", () => {
      const box = { height: 280, width: 400, x: 1800, y: 900 };

      expect(
        workspaceNamed(loaded(desk(["a"]), saved(floatingAt(box))), "1").floats,
      ).toMatchObject([box]);
    });
  });

  it("puts every window it tiles in a tab group", () => {
    const tree = saved(desk(["a"]));
    const bare: SavedTree = {
      ...tree,
      workspaces: tree.workspaces.map((found) => ({
        ...found,
        workspace:
          found.workspace.name === "1"
            ? {
                ...found.workspace,
                tiling: { depth: 0, root: LayoutNode.Window(APP("a"), 1) },
              }
            : found.workspace,
      })),
    };

    expect(
      workspaceNamed(loaded(desk(["a"]), bare), "1").tiling.root,
    ).toMatchObject({ layout: Layout.Tabbed });
  });
});
