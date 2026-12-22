import { describe, expect, it } from "bun:test";

import { parseSavedTree } from "./saved-tree";
import { Layout, LayoutNode } from "./tree/node";

const BOX = { height: 1080, width: 1920, x: 0, y: 0 };

/** A workspace as `get-tree` prints it, with `changed` over it. */
const workspace = (changed: Readonly<Record<string, unknown>> = {}) => ({
  floats: [],
  focused_window: null,
  fullscreen: null,
  name: "1",
  tiling: { depth: 0 },
  ...changed,
});

/** A tab group as `get-tree` prints it: `kind` 0, `layout` 3. */
const tabs = (...ids: readonly string[]) => ({
  children: ids.map((id) => ({ focusedAt: 0, id, kind: 1 })),
  focused: 0,
  fractions: ids.map(() => 1 / ids.length),
  kind: 0,
  layout: 3,
});

const float = (root: unknown) => ({
  bare: false,
  depth: 1,
  height: 400,
  root,
  scratchpad: false,
  width: 600,
  x: 10,
  y: 20,
});

const parsed = (tree: unknown) => parseSavedTree(JSON.stringify(tree));

/** Why `tree` is refused. */
const refusal = (tree: unknown): string =>
  parsed(tree).match({
    Err: (error) => error,
    Ok: () => {
      throw new Error("the tree was accepted");
    },
  });

describe("parseSavedTree", () => {
  it("reads a tree saved by an earlier session, by the numbers it holds", () => {
    // Saved trees outlive the shell, so renumbering `Layout` or `NodeKind`
    // would load them as something else.
    const split = {
      children: [tabs("app:a", "app:b"), { ...tabs("app:c"), layout: 2 }],
      focused: 1,
      fractions: [0.52, 0.48],
      kind: 0,
      layout: 1,
    };

    const [saved] = parsed({
      workspaces: [
        workspace({
          focused_window: "app:c",
          tiling: { depth: 2, root: split },
        }),
      ],
    }).match({
      Err: (error) => {
        throw new Error(error);
      },
      Ok: ({ workspaces }) => workspaces,
    });

    expect(saved?.workspace.tiling).toStrictEqual({
      depth: 2,
      root: LayoutNode.Container(
        Layout.SplitV,
        [
          LayoutNode.Container(Layout.Tabbed, [
            LayoutNode.Window("app:a"),
            LayoutNode.Window("app:b"),
          ]),
          LayoutNode.Container(Layout.Stacking, [LayoutNode.Window("app:c")]),
        ],
        1,
        [0.52, 0.48],
      ),
    });
  });

  it("focuses the window `focused_window` names, tiled or floating", () => {
    const focusing = (focused_window: string) =>
      parsed({
        workspaces: [
          workspace({
            floats: [float(tabs("app:c", "app:d"))],
            focused_window,
            tiling: { depth: 1, root: tabs("app:a", "app:b") },
          }),
        ],
      }).map(({ workspaces }) =>
        workspaces.map(({ workspace: { floatFocus, floats, tiling } }) => [
          floatFocus,
          floats.map(({ root }) => "focused" in root && root.focused),
          tiling.root !== undefined &&
            "focused" in tiling.root &&
            tiling.root.focused,
        ]),
      );

    expect(focusing("app:b").unwrapOr([])).toStrictEqual([[undefined, [0], 1]]);
    expect(focusing("app:d").unwrapOr([])).toStrictEqual([["app:d", [1], 0]]);
  });

  it("refuses what is no JSON", () => {
    expect(parseSavedTree("tree").isErr()).toBe(true);
  });

  it.each<readonly [string, unknown, string]>([
    ["no workspaces", {}, "workspaces"],
    [
      "a workspace there is none of",
      { workspaces: [workspace({ name: "11" })] },
      "workspaces[0].name",
    ],
    [
      "a workspace twice",
      { workspaces: [workspace(), workspace()] },
      "names workspace 1 twice",
    ],
    [
      "a window twice",
      {
        scratchpad: ["app:a"],
        workspaces: [workspace({ tiling: { depth: 1, root: tabs("app:a") } })],
      },
      "names window app:a twice",
    ],
    [
      "one workspace on two screens",
      {
        screens: [
          { box: BOX, name: "DP-1", workspace: "1" },
          { box: BOX, name: "DP-2", workspace: "1" },
        ],
        workspaces: [],
      },
      "shows workspace 1 twice",
    ],
    [
      "a screen twice",
      {
        screens: [
          { box: BOX, name: "DP-1", workspace: "1" },
          { box: BOX, name: "DP-1", workspace: "2" },
        ],
        workspaces: [],
      },
      "names screen DP-1 twice",
    ],
    [
      "a focused screen it does not list",
      { focused_screen: "DP-1", workspaces: [] },
      "lists no screen DP-1",
    ],
    [
      "a focused window off the workspace",
      { workspaces: [workspace({ focused_window: "app:a" })] },
      "holds no window app:a",
    ],
    [
      "a fullscreen window off the workspace",
      {
        workspaces: [
          workspace({ fullscreen: { global: false, id: "app:a", up: 0 } }),
        ],
      },
      "holds no window app:a",
    ],
    [
      "a fullscreen group above the root",
      {
        workspaces: [
          workspace({
            fullscreen: { global: false, id: "app:a", up: 2 },
            tiling: { depth: 1, root: tabs("app:a") },
          }),
        ],
      },
      "has no container 2 above app:a",
    ],
    [
      "a container of nothing",
      { workspaces: [workspace({ tiling: { depth: 0, root: tabs() } })] },
      "children",
    ],
    [
      "a focus on no child",
      {
        workspaces: [
          workspace({
            tiling: { depth: 1, root: { ...tabs("app:a"), focused: 1 } },
          }),
        ],
      },
      "a container of 1 has no child 1",
    ],
    [
      "fractions that are not one per child",
      {
        workspaces: [
          workspace({
            tiling: { depth: 1, root: { ...tabs("app:a"), fractions: [] } },
          }),
        ],
      },
      "one fraction per child, summing to 1",
    ],
    [
      "fractions that do not sum to 1",
      {
        workspaces: [
          workspace({
            tiling: { depth: 1, root: { ...tabs("app:a"), fractions: [0.5] } },
          }),
        ],
      },
      "one fraction per child, summing to 1",
    ],
  ])("refuses %s, saying so", (_, tree, why) => {
    expect(refusal(tree)).toContain(why);
  });
});
