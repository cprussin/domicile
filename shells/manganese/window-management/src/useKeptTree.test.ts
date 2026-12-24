import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";
import {
  FakeDesktop,
  fakeBrowserWindow,
} from "@domicile-desktop/sdk/fake-desktop";
import type { Display } from "@domicile-desktop/sdk-component-library/display-source";
import { act, renderHook } from "@testing-library/react";

import { floatingRulesSchema } from "./floating/floating-rules";
import { KEPT_TREE_KEY } from "./kept-tree";
import { RETURN_MS, STILL_MS, useKeptTree } from "./useKeptTree";
import { useWindows } from "./useWindows";
import { WindowAction } from "./window-state";
import { windowsOn } from "./workspace";

const DISPLAYS: readonly Display[] = [
  { name: "left", position: [0, 0], scale: 1, size: [1920, 1080] },
];
const RULES = floatingRulesSchema.parse([]);

/** A new page of the desk, on a host with no windows yet. */
const page = () => {
  const host = new FakeDesktop();
  const { result, unmount } = renderHook(() => {
    const windows = useWindows(host.domicile, DISPLAYS, RULES);
    useKeptTree(host.domicile, windows, windows.act);
    return windows;
  });
  return {
    does: (action: WindowAction) => {
      act(() => result.current.act(action));
    },
    host,
    /** The windows on each workspace that has any, and the one shown. */
    get layout() {
      const { screens, workspaces } = result.current;
      return {
        shown: screens[0]?.current,
        windows: Object.fromEntries(
          workspaces
            .map((workspace) => [workspace.name, windowsOn(workspace)] as const)
            .filter(([, windows]) => windows.length > 0),
        ),
      };
    },
    /** A window the compositor lists, by an id it keeps across pages. */
    opens: (appId: string, toplevelId: string | undefined = `id-${appId}`) => {
      act(() => host.appear(appId, { title: appId, toplevelId }));
    },
    unmount,
  };
};

const waits = (ms: number) => {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
};

/** Leaves a tree of kitty on 3 and foot on 5, showing 5, for the next page. */
const leaves = () => {
  const last = page();
  last.does(WindowAction.WorkspaceSelected("3"));
  last.opens("kitty");
  last.does(WindowAction.WorkspaceSelected("5"));
  last.opens("foot");
  waits(STILL_MS);
  last.unmount();
};

describe(useKeptTree, () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("puts windows back on their workspaces, as each is listed", () => {
    leaves();
    const next = page();
    // The host names its windows afresh, and lists them in any order.
    next.opens("1", "id-foot");
    next.opens("2", "id-kitty");

    expect(next.layout).toEqual({
      shown: "5",
      windows: { "3": ["app:2"], "5": ["app:1"] },
    });
  });

  it("puts back a window whose id the compositor gives after it opens", () => {
    leaves();
    const next = page();
    next.opens("1", "id-foot");
    act(() => next.host.appear("2", { toplevelId: undefined }));
    act(() => next.host.change("2", { toplevelId: "id-kitty" }));

    expect(next.layout).toEqual({
      shown: "5",
      windows: { "3": ["app:2"], "5": ["app:1"] },
    });
  });

  it("starts anew when none of its windows is open", () => {
    leaves();
    const next = page();
    next.opens("kitty", "id-other");

    expect(next.layout).toEqual({
      shown: "1",
      windows: { "1": ["app:kitty"] },
    });
  });

  it("leaves windows alone once it has waited for the closed ones", () => {
    leaves();
    const next = page();
    next.opens("kitty");
    waits(RETURN_MS);
    next.does(WindowAction.WorkspaceSelected("7"));
    next.opens("foot");

    expect(next.layout).toEqual({
      shown: "7",
      windows: { "3": ["app:kitty"], "7": ["app:foot"] },
    });
  });

  it("keeps the last tree until its windows had time to come back", () => {
    leaves();
    const between = page();
    between.opens("kitty");
    waits(STILL_MS);
    between.unmount();
    const next = page();
    next.opens("kitty");
    next.opens("foot");

    expect(next.layout).toEqual({
      shown: "5",
      windows: { "3": ["app:kitty"], "5": ["app:foot"] },
    });
  });

  it("keeps no window's title", () => {
    const last = page();
    last.opens("Secret plans");
    act(() =>
      last.host.set({
        browser: {
          windows: [
            fakeBrowserWindow("1", "https://a.example/", {
              title: "Secret page",
            }),
          ],
        },
      }),
    );
    waits(STILL_MS);

    const kept = globalThis.localStorage.getItem(KEPT_TREE_KEY);
    expect(kept).toContain("id-Secret plans");
    expect(kept).not.toContain("Secret page");
    expect(kept).not.toContain('"title"');
  });

  it("starts anew from a tree it can't read", () => {
    globalThis.localStorage.setItem(KEPT_TREE_KEY, "{}");
    const next = page();
    next.opens("kitty");

    expect(next.layout).toEqual({
      shown: "1",
      windows: { "1": ["app:kitty"] },
    });
  });
});
